"""Console catalogue: every GUI action is an AWS API call, run through the same root-signed client."""

from __future__ import annotations

import html
import json
import re
import time
import uuid
from urllib.parse import quote, urlencode
from xml.etree.ElementTree import Element, SubElement, register_namespace, tostring

from defusedxml import ElementTree as DefusedTree

import buckets


def field(name, label="", required=False, kind="text", placeholder="", default=""):
    return {
        "name": name,
        "label": label or name,
        "required": required,
        "type": kind,
        "placeholder": placeholder,
        "default": default,
    }


def _query(service, action, version="2010-05-08", names=(), ok=(200,), transform=None):
    def run(params, account, region, call, s3):
        sent = {name: params[name] for name in names if str(params.get(name, "")).strip()}
        if transform:
            sent = transform(sent)
        status, body = call(
            account, region, service, action=action, params=sent, version=version
        )
        return status in ok, status, body

    return run


def _rest_json(service, path, names=(), build=None, ok=(200,)):
    """A rest-json call: a JSON body to a path, with no query protocol and no target header."""

    def run(params, account, region, call, rest):
        body = build(params) if build else {
            name: params[name] for name in names if str(params.get(name, "")).strip()
        }
        status, text = rest(service, account, region, "POST", path, json.dumps(body))
        return status in ok, status, text

    return run


def _instance_ids(params):
    """EC2 lifecycle calls take a numbered list, not a bare InstanceId."""
    return {"InstanceId.1": params["InstanceId"]} if params.get("InstanceId") else {}


def _json(service, target, names=(), build=None, ok=(200,)):
    def run(params, account, region, call, s3):
        body = build(params) if build else {
            name: params[name] for name in names if str(params.get(name, "")).strip()
        }
        status, text = call(
            account, region, service, target=target, body=body
        )
        return status in ok, status, text

    return run


def _ssm_send_command_body(params):
    raw_commands = params.get("Commands")
    if isinstance(raw_commands, (list, tuple)):
        commands = [str(entry) for entry in raw_commands if str(entry).strip()]
    else:
        command = str(raw_commands or "").strip()
        commands = [command] if command else []
    raw_ids = params.get("InstanceIds")
    if isinstance(raw_ids, (list, tuple)):
        instance_ids = [str(entry).strip() for entry in raw_ids if str(entry).strip()]
    else:
        instance_ids = [part.strip() for part in re.split(r"[,\n]", str(raw_ids or "")) if part.strip()]
    return {
        "DocumentName": "AWS-RunShellScript",
        "InstanceIds": instance_ids,
        "Parameters": {"commands": commands},
    }


def _s3(method, path, body="", quote_params=()):
    def run(params, account, region, call, rest):
        # A request line cannot carry a raw key: percent-encode the path values, keeping "/" literal.
        values = {
            name: quote(str(params[name]), safe="/") if name in quote_params else params[name]
            for name in params
        }
        target = path.format(**values)
        # `body` may be a callable when the payload depends on the form or region.
        payload = body(params, region) if callable(body) else body
        status, text = rest("s3", account, region, method, target, payload or "")
        return 200 <= status < 300, status, text

    return run


def _create_bucket_body(_params, region):
    """A bare create still has to name the region on every non-us-east-1 endpoint."""
    return buckets.location_constraint(region)


def _object_body(params, _region):
    """PutObject's payload is the form's Body field; the bucket and key are path."""
    return params.get("Body") or ""


def _rest(service, method, path):
    def run(params, account, region, call, rest):
        target = path.format(**params)
        status, text = rest(service, account, region, method, target)
        return 200 <= status < 300, status, text

    return run


def _lambda_invoke(params, account, region, call, rest):
    headers = None
    invocation = str(params.get("InvocationType") or "").strip()
    if invocation:
        headers = {"X-Amz-Invocation-Type": invocation}
    status, text = rest(
        "lambda",
        account,
        region,
        "POST",
        "/2015-03-31/functions/" + params["FunctionName"] + "/invocations",
        params.get("Payload") or "{}",
        headers,
    )
    return 200 <= status < 300, status, text


def _logs_integer(name, params):
    """A number a form sent as text."""
    text = str(params.get(name, "")).strip()
    return int(text) if text else None


def _logs_retention(params):
    body = {"logGroupName": params["logGroupName"]}
    days = _logs_integer("retentionInDays", params)
    if days is not None:
        body["retentionInDays"] = days
    return body


def _logs_events(params):
    body = {"logGroupName": params["logGroupName"], "logStreamName": params["logStreamName"]}
    for name in ("startTime", "endTime", "limit"):
        value = _logs_integer(name, params)
        if value is not None:
            body[name] = value
    if str(params.get("startFromHead", "")).strip().lower() in ("true", "yes", "1"):
        body["startFromHead"] = True
    return body


def _logs_filter(params):
    body = {"logGroupName": params["logGroupName"]}
    if str(params.get("filterPattern", "")).strip():
        body["filterPattern"] = params["filterPattern"]
    streams = _logs_tag_keys(params.get("logStreamNames"))
    if streams:
        body["logStreamNames"] = streams
    for name in ("startTime", "endTime", "limit"):
        value = _logs_integer(name, params)
        if value is not None:
            body[name] = value
    return body


def _logs_tags_map(text):
    if isinstance(text, dict):
        return {str(key): str(value) for key, value in text.items()}
    tags = {}
    for pair in str(text or "").split(","):
        key, separator, value = pair.partition("=")
        if separator and key.strip():
            tags[key.strip()] = value.strip()
    return tags


def _logs_tag_keys(text):
    if isinstance(text, (list, tuple)):
        return [str(item).strip() for item in text if str(item).strip()]
    return [part.strip() for part in re.split(r"[,\n]", str(text or "")) if part.strip()]


def _logs_create_group(params):
    body = {"logGroupName": params["logGroupName"]}
    if str(params.get("logGroupClass", "")).strip():
        body["logGroupClass"] = params["logGroupClass"]
    if str(params.get("kmsKeyId", "")).strip():
        body["kmsKeyId"] = params["kmsKeyId"]
    if str(params.get("deletionProtectionEnabled", "")).strip().lower() in (
        "true",
        "1",
        "yes",
        "on",
    ):
        body["deletionProtectionEnabled"] = True
    tags = _logs_tags_map(params.get("tags"))
    if tags:
        body["tags"] = tags
    return body


def _logs_metric_filter(params):
    transformation = {
        "metricName": params["metricName"],
        "metricNamespace": params["metricNamespace"],
        "metricValue": str(params.get("metricValue") or "1"),
    }
    if str(params.get("defaultValue", "")).strip():
        transformation["defaultValue"] = str(params["defaultValue"])
    if str(params.get("unit", "")).strip():
        transformation["unit"] = str(params["unit"]).strip()
    dimensions = []
    for part in str(params.get("dimensions", "")).split(","):
        if "=" in part:
            key, value = part.split("=", 1)
            if key.strip() and value.strip():
                dimensions.append({"key": key.strip(), "value": value.strip()})
    if dimensions:
        transformation["dimensions"] = dimensions
    return {
        "logGroupName": params["logGroupName"],
        "filterName": params["filterName"],
        "filterPattern": params.get("filterPattern", ""),
        "metricTransformations": [transformation],
    }


def _logs_subscription_filter(params):
    body = {
        "logGroupName": params["logGroupName"],
        "filterName": params["filterName"],
        "destinationArn": params["destinationArn"],
        "filterPattern": params.get("filterPattern", ""),
    }
    if str(params.get("distribution", "")).strip():
        body["distribution"] = params["distribution"]
    if str(params.get("roleArn", "")).strip():
        body["roleArn"] = params["roleArn"]
    return body


def _logs_query(params):
    body = {
        "queryString": params["queryString"],
        "logGroupNames": _logs_tag_keys(params.get("logGroupNames") or params.get("logGroupName")),
    }
    for name in ("startTime", "endTime", "limit"):
        value = _logs_integer(name, params)
        if value is not None:
            body[name] = value
    return body


def _logs_delivery_destination(params):
    body = {
        "name": params["name"],
        "deliveryDestinationConfiguration": {
            "destinationResourceArn": params["destinationResourceArn"]
        },
    }
    if str(params.get("outputFormat", "")).strip():
        body["outputFormat"] = params["outputFormat"]
    return body


def _logs_delivery(params):
    body = {
        "deliverySourceName": params["deliverySourceName"],
        "deliveryDestinationArn": params["deliveryDestinationArn"],
    }
    fields = _logs_tag_keys(params.get("recordFields"))
    if fields:
        body["recordFields"] = fields
    if str(params.get("fieldDelimiter", "")).strip():
        body["fieldDelimiter"] = params["fieldDelimiter"]
    return body


def _logs_destination(params):
    body = {
        "destinationName": params["destinationName"],
        "targetArn": params["targetArn"],
        "roleArn": params["roleArn"],
    }
    if str(params.get("accessPolicy", "")).strip():
        body["accessPolicy"] = params["accessPolicy"]
    return body


def _logs_listing(prefix_name=None, extra=(), names=()):
    def build(params):
        body = {}
        for name in names:
            if str(params.get(name, "")).strip():
                body[name] = params[name]
        if prefix_name and str(params.get(prefix_name, "")).strip():
            body[prefix_name] = params[prefix_name]
        for name in extra:
            if str(params.get(name, "")).strip():
                body[name] = params[name]
        value = _logs_integer("limit", params)
        if value is not None:
            body["limit"] = value
        return body

    return build


CW_TARGET = "GraniteServiceVersion20100801."


def _cw_list(text):
    if isinstance(text, list):
        return [str(item).strip() for item in text if str(item).strip()]
    return [part.strip() for part in str(text or "").split(",") if part.strip()]


def _cw_number(value):
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, (int, float)):
        return value
    text = str(value).strip()
    number = float(text)
    return int(number) if number.is_integer() and "." not in text else number


def _cw_bool(value):
    if isinstance(value, bool):
        return value
    text = str(value or "").strip().lower()
    if text in ("true", "yes", "1", "on"):
        return True
    if text in ("false", "no", "0", "off"):
        return False
    return None


def _cw_timestamp(value):
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, (int, float)):
        return value
    text = str(value).strip()
    try:
        number = float(text)
    except ValueError:
        return text
    return int(number) if number.is_integer() else number


def _cw_dimensions(text):
    if isinstance(text, list):
        return text
    if isinstance(text, dict):
        return [{"Name": str(key), "Value": str(value)} for key, value in text.items()]
    dimensions = []
    for pair in str(text or "").split(","):
        pair = pair.strip()
        if not pair:
            continue
        name, separator, value = pair.partition("=")
        if not separator:
            name, separator, value = pair.partition(":")
        if separator and name.strip():
            dimensions.append({"Name": name.strip(), "Value": value.strip()})
    return dimensions


def _cw_tags(text):
    if isinstance(text, list):
        tags = []
        for item in text:
            if isinstance(item, dict):
                tags.append(
                    {"Key": str(item.get("Key", "")), "Value": str(item.get("Value", ""))}
                )
            else:
                key, separator, value = str(item).partition("=")
                if separator and key.strip():
                    tags.append({"Key": key.strip(), "Value": value.strip()})
        return tags
    if isinstance(text, dict):
        return [{"Key": str(key), "Value": str(value)} for key, value in text.items()]
    tags = []
    for pair in str(text or "").split(","):
        key, separator, value = pair.partition("=")
        if separator and key.strip():
            tags.append({"Key": key.strip(), "Value": value.strip()})
    return tags


def _cw_json(value, default):
    if value is None or (isinstance(value, str) and not value.strip()):
        return default
    if isinstance(value, (list, dict)):
        return value
    return json.loads(str(value))


def _cw_put_metric_data(params):
    body = {"Namespace": params.get("Namespace", "")}
    if str(params.get("MetricDataJson", "")).strip():
        body["MetricData"] = _cw_json(params.get("MetricDataJson"), [])
        return body
    datum = {}
    for name in ("MetricName", "Unit"):
        value = str(params.get(name, "")).strip()
        if value:
            datum[name] = value
    value = _cw_number(params.get("Value"))
    if value is not None:
        datum["Value"] = value
    dimensions = _cw_dimensions(params.get("Dimensions"))
    if dimensions:
        datum["Dimensions"] = dimensions
    timestamp = _cw_timestamp(params.get("Timestamp"))
    if timestamp is not None:
        datum["Timestamp"] = timestamp
    body["MetricData"] = [datum] if datum else []
    return body


def _cw_get_metric_statistics(params):
    body = {
        "Namespace": params.get("Namespace", ""),
        "MetricName": params.get("MetricName", ""),
    }
    for name in ("StartTime", "EndTime"):
        value = _cw_timestamp(params.get(name))
        if value is not None:
            body[name] = value
    period = _cw_number(params.get("Period"))
    if period is not None:
        body["Period"] = period
    for name, key in (("Statistics", "Statistics"), ("ExtendedStatistics", "ExtendedStatistics")):
        values = _cw_list(params.get(name))
        if values:
            body[key] = values
    dimensions = _cw_dimensions(params.get("Dimensions"))
    if dimensions:
        body["Dimensions"] = dimensions
    return body


def _cw_get_metric_data(params):
    raw = params.get("QueriesJson")
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        raw = params.get("MetricDataQueries")
    queries = _cw_json(raw, []) if raw not in (None, "") else []
    if not queries and params.get("MetricName"):
        metric = {
            "Namespace": params.get("Namespace", ""),
            "MetricName": params.get("MetricName", ""),
        }
        dimensions = _cw_dimensions(params.get("Dimensions"))
        if dimensions:
            metric["Dimensions"] = dimensions
        metric_stat = {
            "Metric": metric,
            "Period": _cw_number(params.get("Period")) or 60,
            "Stat": str(params.get("Statistic") or params.get("Stat") or "Average"),
        }
        queries = [{"Id": "m1", "MetricStat": metric_stat}]
    body = {"MetricDataQueries": queries}
    for name in ("StartTime", "EndTime"):
        value = _cw_timestamp(params.get(name))
        if value is not None:
            body[name] = value
    for name in ("ScanBy", "MaxDatapoints", "NextToken"):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = _cw_number(text) if name == "MaxDatapoints" else text
    return body


def _cw_list_metrics(params):
    body = {}
    for name in ("Namespace", "MetricName", "NextToken"):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = text
    dimensions = _cw_dimensions(params.get("Dimensions"))
    if dimensions:
        body["Dimensions"] = dimensions
    recently_active = str(params.get("RecentlyActive", "")).strip().upper()
    if recently_active == "PT3H":
        body["RecentlyActive"] = recently_active
    return body


def _cw_put_metric_alarm(params):
    body = {"AlarmName": params.get("AlarmName", "")}
    for name in (
        "AlarmDescription",
        "MetricName",
        "Namespace",
        "Statistic",
        "ExtendedStatistic",
        "ComparisonOperator",
        "TreatMissingData",
        "Unit",
        "EvaluateLowSampleCountPercentile",
        "ThresholdMetricId",
    ):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = text
    for name in ("Period", "EvaluationPeriods", "DatapointsToAlarm"):
        value = _cw_number(params.get(name))
        if value is not None:
            body[name] = value
    threshold = _cw_number(params.get("Threshold"))
    if threshold is not None:
        body["Threshold"] = threshold
    dimensions = _cw_dimensions(params.get("Dimensions"))
    if dimensions:
        body["Dimensions"] = dimensions
    for name in ("AlarmActions", "OKActions", "InsufficientDataActions"):
        actions = _cw_list(params.get(name))
        if actions:
            body[name] = actions
    enabled = _cw_bool(params.get("ActionsEnabled"))
    if enabled is not None:
        body["ActionsEnabled"] = enabled
    tags = _cw_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    if str(params.get("MetricsJson", "")).strip():
        body["Metrics"] = _cw_json(params.get("MetricsJson"), [])
    return body


def _cw_put_composite_alarm(params):
    body = {
        "AlarmName": params.get("AlarmName", ""),
        "AlarmRule": params.get("AlarmRule", ""),
    }
    description = str(params.get("AlarmDescription", "")).strip()
    if description:
        body["AlarmDescription"] = description
    for name in ("AlarmActions", "OKActions", "InsufficientDataActions"):
        actions = _cw_list(params.get(name))
        if actions:
            body[name] = actions
    enabled = _cw_bool(params.get("ActionsEnabled"))
    if enabled is not None:
        body["ActionsEnabled"] = enabled
    tags = _cw_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    suppressor = str(params.get("ActionsSuppressor", "")).strip()
    if suppressor:
        body["ActionsSuppressor"] = suppressor
    for name in ("ActionsSuppressorWaitPeriod", "ActionsSuppressorExtensionPeriod"):
        value = _cw_number(params.get(name))
        if value is not None:
            body[name] = value
    return body


def _cw_describe_alarms(params):
    body = {}
    names = _cw_list(params.get("AlarmNames"))
    if names:
        body["AlarmNames"] = names
    for name in ("AlarmNamePrefix", "StateValue", "NextToken"):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = text
    types = _cw_list(params.get("AlarmTypes"))
    if types:
        body["AlarmTypes"] = types
    max_records = _cw_number(params.get("MaxRecords"))
    if max_records is not None:
        body["MaxRecords"] = max_records
    return body


def _cw_describe_alarms_for_metric(params):
    body = {
        "Namespace": params.get("Namespace", ""),
        "MetricName": params.get("MetricName", ""),
    }
    for name in ("Statistic", "ExtendedStatistic", "Unit"):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = text
    period = _cw_number(params.get("Period"))
    if period is not None:
        body["Period"] = period
    dimensions = _cw_dimensions(params.get("Dimensions"))
    if dimensions:
        body["Dimensions"] = dimensions
    return body


def _cw_describe_alarm_history(params):
    body = {}
    for name in ("AlarmName", "HistoryItemType", "ScanBy", "NextToken"):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = text
    types = _cw_list(params.get("AlarmTypes"))
    if types:
        body["AlarmTypes"] = types
    for name in ("StartDate", "EndDate"):
        value = _cw_timestamp(params.get(name))
        if value is not None:
            body[name] = value
    max_records = _cw_number(params.get("MaxRecords"))
    if max_records is not None:
        body["MaxRecords"] = max_records
    return body


def _cw_alarm_names(params):
    return {"AlarmNames": _cw_list(params.get("AlarmNames"))}


def _cw_set_alarm_state(params):
    body = {
        "AlarmName": params.get("AlarmName", ""),
        "StateValue": params.get("StateValue", ""),
        "StateReason": params.get("StateReason", ""),
    }
    reason_data = str(params.get("StateReasonData", "")).strip()
    if reason_data:
        body["StateReasonData"] = reason_data
    return body


def _cw_tag_resource(params):
    return {
        "ResourceARN": params.get("ResourceARN", ""),
        "Tags": _cw_tags(params.get("Tags")),
    }


def _cw_untag_resource(params):
    return {
        "ResourceARN": params.get("ResourceARN", ""),
        "TagKeys": _cw_list(params.get("TagKeys")),
    }


def _cw_list_tags_for_resource(params):
    return {"ResourceARN": params.get("ResourceARN", "")}


def _cw_put_dashboard(params):
    return {
        "DashboardName": params.get("DashboardName", ""),
        "DashboardBody": params.get("DashboardBody", ""),
    }


def _cw_get_dashboard(params):
    return {"DashboardName": params.get("DashboardName", "")}


def _cw_delete_dashboards(params):
    return {"DashboardNames": _cw_list(params.get("DashboardNames"))}


def _cw_list_dashboards(params):
    body = {}
    for name in ("DashboardNamePrefix", "NextToken"):
        text = str(params.get(name, "")).strip()
        if text:
            body[name] = text
    return body


def _put_item(params):
    item = json.loads(params.get("ItemJson") or "{}")
    return {
        "TableName": params["TableName"],
        "Item": {key: {"S": str(value)} for key, value in item.items()},
    }


def _scan(params):
    body = {"TableName": params["TableName"]}
    if str(params.get("Limit", "")).strip():
        body["Limit"] = int(params["Limit"])
    return body


def _create_table(params):
    name = params.get("PartitionKey") or "pk"
    return {
        "TableName": params["TableName"],
        "BillingMode": "PAY_PER_REQUEST",
        "AttributeDefinitions": [
            {"AttributeName": name, "AttributeType": params.get("PartitionKeyType") or "S"}
        ],
        "KeySchema": [{"AttributeName": name, "KeyType": "HASH"}],
    }


def _ecr_new_repository(params):
    """CreateRepository's optional half: mutability is upper-cased, scanning only when asked."""
    body = {"repositoryName": params["repositoryName"]}
    mutability = str(params.get("imageTagMutability", "")).strip().upper()
    if mutability:
        body["imageTagMutability"] = mutability
    if params.get("scanOnPush"):
        body["imageScanningConfiguration"] = {"scanOnPush": True}
    return body


def _ecr_image_ids(params):
    """List/Describe images: a comma-separated tag list, and a digest when the value carries a colon."""
    body = {"repositoryName": params["repositoryName"]}
    ids = []
    for value in str(params.get("imageIds", "")).split(","):
        value = value.strip()
        if not value:
            continue
        ids.append({"imageDigest": value} if ":" in value else {"imageTag": value})
    if ids:
        body["imageIds"] = ids
    return body


def _ecr_scanning_configuration(params):
    return {
        "repositoryName": params["repositoryName"],
        "imageScanningConfiguration": {"scanOnPush": bool(params.get("scanOnPush"))},
    }


def _ecr_mutability(params):
    return {
        "repositoryName": params["repositoryName"],
        "imageTagMutability": str(params.get("imageTagMutability", "MUTABLE")).strip().upper(),
    }


def _ecr_tag_list(text):
    """`key=value, key2=value2` from one form field, because a tag set is a list of objects."""
    tags = []
    for pair in str(text or "").split(","):
        key, _, value = pair.partition("=")
        key = key.strip()
        if key:
            tags.append({"Key": key, "Value": value.strip()})
    return tags


def _ecr_tags(operation):
    """The tag operations name the repository by ARN, which the page knows only as a name."""

    def run(params, account, region, call, s3):
        body = {
            "resourceArn": params.get("resourceArn")
            or f"arn:aws:ecr:{region}:{account}:repository/{params['repositoryName']}"
        }
        if operation == "TagResource":
            body["tags"] = _ecr_tag_list(params.get("tags"))
        if operation == "UntagResource":
            body["tagKeys"] = [
                key.strip()
                for key in str(params.get("tagKeys", "")).split(",")
                if key.strip()
            ]
        status, text = call(
            account,
            region,
            "ecr",
            target=f"AmazonEC2ContainerRegistry_V20150921.{operation}",
            body=body,
        )
        return status == 200, status, text

    return run


def _ecr_batch_delete(params):
    body = _ecr_image_ids(params)
    if not body.get("imageIds"):
        raise ValueError("at least one image tag or digest is required")
    return body


def _pass_state(params):
    return params.get("definition") or json.dumps(
        {"StartAt": "Done", "States": {"Done": {"Type": "Succeed"}}}
    )
def _put_item(params):
    return {"TableName": params["TableName"], "Item": _attributes(_document(params, "ItemJson"))}


def _document(params, name):
    """A JSON textarea as an object; an empty box is an empty object."""
    text = str(params.get(name) or "").strip() or "{}"
    value = json.loads(text)
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be a JSON object")
    return value


def _typed(value):
    """A console value in DynamoDB's typed form: strings, numbers and booleans are enough for a form."""
    if isinstance(value, bool):
        return {"BOOL": value}
    if isinstance(value, (int, float)):
        return {"N": str(value)}
    return {"S": str(value)}


def _attributes(raw):
    return {name: _typed(value) for name, value in raw.items()}


def _key_body(params):
    return {
        "TableName": params["TableName"],
        "Key": _attributes(_document(params, "KeyJson")),
    }


def _delete_item(params):
    body = _key_body(params)
    body["ReturnValues"] = "ALL_OLD"
    return body


def _update_item(params):
    attributes = _document(params, "AttributesJson")
    if not attributes:
        raise ValueError("AttributesJson needs at least one attribute")
    names = {f"#a{index}": name for index, name in enumerate(attributes)}
    values = {f":a{index}": _typed(value) for index, value in enumerate(attributes.values())}
    body = _key_body(params)
    body["UpdateExpression"] = "SET " + ", ".join(
        f"{name} = {value}" for name, value in zip(names, values)
    )
    body["ExpressionAttributeNames"] = names
    body["ExpressionAttributeValues"] = values
    body["ReturnValues"] = "ALL_NEW"
    return body


def _ddb_query(params):
    attributes = _document(params, "KeyJson")
    if not attributes:
        raise ValueError("KeyJson needs at least one attribute")
    names = {f"#k{index}": name for index, name in enumerate(attributes)}
    values = {f":k{index}": _typed(value) for index, value in enumerate(attributes.values())}
    body = {
        "TableName": params["TableName"],
        "KeyConditionExpression": " AND ".join(
            f"{name} = {value}" for name, value in zip(names, values)
        ),
        "ExpressionAttributeNames": names,
        "ExpressionAttributeValues": values,
    }
    if str(params.get("Limit", "")).strip():
        body["Limit"] = int(params["Limit"])
    return body


def _batch_write(params):
    items = json.loads(params.get("ItemsJson") or "[]")
    keys = json.loads(params.get("DeleteKeysJson") or "[]")
    if not isinstance(items, list) or not isinstance(keys, list):
        raise ValueError("ItemsJson and DeleteKeysJson must be JSON arrays")
    requests = [{"PutRequest": {"Item": _attributes(item)}} for item in items]
    requests += [{"DeleteRequest": {"Key": _attributes(key)}} for key in keys]
    return {"RequestItems": {params["TableName"]: requests}}


def _enabled(params, name="Enabled"):
    return str(params.get(name, "")).strip().lower() in ("true", "1", "yes", "on")


def _time_to_live(params):
    specification = {"Enabled": _enabled(params)}
    if str(params.get("AttributeName", "")).strip():
        specification["AttributeName"] = params["AttributeName"]
    return {"TableName": params["TableName"], "TimeToLiveSpecification": specification}


def _continuous_backups(params):
    return {
        "TableName": params["TableName"],
        "PointInTimeRecoverySpecification": {
            "PointInTimeRecoveryEnabled": _enabled(params)
        },
    }


def _table_arn(params, account, region):
    return str(params.get("TableArn") or "").strip() or (
        f"arn:aws:dynamodb:{region}:{account}:table/{params['TableName']}"
    )


def _list_tags(params, account, region):
    return {"ResourceArn": _table_arn(params, account, region)}


def _tag_resource(params, account, region):
    body = {
        "ResourceArn": _table_arn(params, account, region),
        "Tags": [
            {"Key": key, "Value": str(value)}
            for key, value in _document(params, "TagsJson").items()
        ],
    }
    return body


def _untag_resource(params, account, region):
    keys = [key.strip() for key in str(params.get("TagKeys") or "").split(",") if key.strip()]
    return {"ResourceArn": _table_arn(params, account, region), "TagKeys": keys}


def _tagged(target, build):
    """A tag call whose body names the table's ARN, which only the account and region can build."""

    def run(params, account, region, call, s3):
        status, text = call(
            account, region, "dynamodb", target=target, body=build(params, account, region)
        )
        return 200 <= status < 300, status, text

    return run


def _create_table(params):
    partition = params.get("PartitionKey") or "pk"
    sort = str(params.get("SortKey") or "").strip()
    definitions = [
        {"AttributeName": partition, "AttributeType": params.get("PartitionKeyType") or "S"}
    ]
    schema = [{"AttributeName": partition, "KeyType": "HASH"}]
    if sort:
        definitions.append(
            {"AttributeName": sort, "AttributeType": params.get("SortKeyType") or "S"}
        )
        schema.append({"AttributeName": sort, "KeyType": "RANGE"})
    return {
        "TableName": params["TableName"],
        "BillingMode": "PAY_PER_REQUEST",
        "AttributeDefinitions": definitions,
        "KeySchema": schema,
    }


def _scan(params):
    body = {"TableName": params["TableName"]}
    if str(params.get("Limit", "")).strip():
        body["Limit"] = int(params["Limit"])
    return body


def _ecr_new_repository(params):
    """CreateRepository's optional half: mutability is upper-cased, scanning only when asked."""
    body = {"repositoryName": params["repositoryName"]}
    mutability = str(params.get("imageTagMutability", "")).strip().upper()
    if mutability:
        body["imageTagMutability"] = mutability
    if params.get("scanOnPush"):
        body["imageScanningConfiguration"] = {"scanOnPush": True}
    return body


def _ecr_image_ids(params):
    """List/Describe images: a comma-separated tag list, and a digest when the value carries a colon."""
    body = {"repositoryName": params["repositoryName"]}
    ids = []
    for value in str(params.get("imageIds", "")).split(","):
        value = value.strip()
        if not value:
            continue
        ids.append({"imageDigest": value} if ":" in value else {"imageTag": value})
    if ids:
        body["imageIds"] = ids
    return body


def _ecr_scanning_configuration(params):
    return {
        "repositoryName": params["repositoryName"],
        "imageScanningConfiguration": {"scanOnPush": bool(params.get("scanOnPush"))},
    }


def _ecr_mutability(params):
    return {
        "repositoryName": params["repositoryName"],
        "imageTagMutability": str(params.get("imageTagMutability", "MUTABLE")).strip().upper(),
    }


def _ecr_tag_list(text):
    """`key=value, key2=value2` from one form field, because a tag set is a list of objects."""
    tags = []
    for pair in str(text or "").split(","):
        key, _, value = pair.partition("=")
        key = key.strip()
        if key:
            tags.append({"Key": key, "Value": value.strip()})
    return tags


def _ecr_tags(operation):
    """The tag operations name the repository by ARN, which the page knows only as a name."""

    def run(params, account, region, call, s3):
        body = {
            "resourceArn": params.get("resourceArn")
            or f"arn:aws:ecr:{region}:{account}:repository/{params['repositoryName']}"
        }
        if operation == "TagResource":
            body["tags"] = _ecr_tag_list(params.get("tags"))
        if operation == "UntagResource":
            body["tagKeys"] = [
                key.strip()
                for key in str(params.get("tagKeys", "")).split(",")
                if key.strip()
            ]
        status, text = call(
            account,
            region,
            "ecr",
            target=f"AmazonEC2ContainerRegistry_V20150921.{operation}",
            body=body,
        )
        return status == 200, status, text

    return run


def _ecr_batch_delete(params):
    body = _ecr_image_ids(params)
    if not body.get("imageIds"):
        raise ValueError("at least one image tag or digest is required")
    return body


def _pass_state(params):
    return params.get("definition") or json.dumps(
        {"StartAt": "Done", "States": {"Done": {"Type": "Succeed"}}}
    )
def _lambda_rest(method, path, names=(), build=None, query=None, ok=None):
    """A Lambda REST call: the path names the resource, the JSON body carries the rest."""

    def run(params, account, region, call, rest):
        target = path.format(**params)
        if query:
            extra = query(params)
            if extra:
                target += "?" + extra
        body = build(params) if build else {
            name: params[name] for name in names if str(params.get(name, "")).strip()
        }
        status, text = rest(
            "lambda", account, region, method, target, json.dumps(body) if body else ""
        )
        accepted = status in ok if ok else 200 <= status < 300
        return accepted, status, text

    return run


def _lambda_alias(params):
    body = {
        "Name": params["Name"],
        "FunctionVersion": str(params.get("FunctionVersion") or "$LATEST"),
    }
    if str(params.get("Description", "")).strip():
        body["Description"] = params["Description"]
    return body


def _lambda_url(params):
    body = {"AuthType": str(params.get("AuthType") or "NONE").upper()}
    if str(params.get("InvokeMode", "")).strip():
        body["InvokeMode"] = str(params["InvokeMode"]).strip().upper()
    return body


def _lambda_permission(params):
    return {
        "StatementId": params["StatementId"],
        "Action": str(params.get("Action") or "lambda:InvokeFunction"),
        "Principal": str(params.get("Principal") or "*"),
    }


def _int_param(name, params):
    text = str(params.get(name, "")).strip()
    return int(text) if text else None


def _lambda_concurrency(params):
    value = _int_param("ReservedConcurrentExecutions", params)
    if value is None:
        raise ValueError("ReservedConcurrentExecutions is required")
    return {"ReservedConcurrentExecutions": value}


def _tag_pairs(text):
    """`key=value, key2=value2` from one form field, because a tag map is not a form field."""
    tags = {}
    for pair in str(text or "").split(","):
        key, _, value = pair.partition("=")
        if key.strip():
            tags[key.strip()] = value.strip()
    return tags


def _lambda_tags(params):
    return {"Tags": _tag_pairs(params.get("Tags"))}


def _lambda_tag_query(params):
    keys = [key.strip() for key in str(params.get("TagKeys", "")).split(",") if key.strip()]
    return urlencode([("tagKeys", key) for key in keys])


def _lambda_esm(params):
    body = {"FunctionName": params["FunctionName"]}
    if str(params.get("EventSourceArn", "")).strip():
        body["EventSourceArn"] = params["EventSourceArn"]
    batch = _int_param("BatchSize", params)
    if batch is not None:
        body["BatchSize"] = batch
    window = _int_param("MaximumBatchingWindowInSeconds", params)
    if window is not None:
        body["MaximumBatchingWindowInSeconds"] = window
    enabled = _lambda_bool(params, "Enabled")
    if enabled is not None:
        body["Enabled"] = enabled
    return body


def _lambda_esm_query(params):
    name = str(params.get("FunctionName", "")).strip()
    return urlencode({"FunctionName": name}) if name else ""


def _lambda_layer(params):
    body = {"Content": {"ZipFile": str(params.get("ZipFile", "")).strip()}}
    if str(params.get("Description", "")).strip():
        body["Description"] = params["Description"]
    runtimes = [
        runtime.strip()
        for runtime in str(params.get("CompatibleRuntimes", "")).split(",")
        if runtime.strip()
    ]
    if runtimes:
        body["CompatibleRuntimes"] = runtimes
    architectures = [
        item.strip()
        for item in str(params.get("CompatibleArchitectures", "")).split(",")
        if item.strip()
    ]
    if architectures:
        body["CompatibleArchitectures"] = architectures
    if str(params.get("LicenseInfo", "")).strip():
        body["LicenseInfo"] = params["LicenseInfo"]
    return body


def _lambda_present(params, name):
    return str(params.get(name, "")).strip() != ""


def _lambda_bool(params, name):
    text = str(params.get(name, "")).strip().lower()
    if text in ("true", "1", "yes", "on"):
        return True
    if text in ("false", "0", "no", "off"):
        return False
    return None


def _lambda_list(value):
    return [item.strip() for item in str(value or "").split(",") if item.strip()]


def _lambda_query(params, names):
    sent = {}
    for name in names:
        if _lambda_present(params, name):
            sent[name] = str(params[name]).strip()
    return urlencode(sent) if sent else ""


def _lambda_qualifier_query(params):
    return _lambda_query(params, ("Qualifier",))


def _lambda_revision_query(params):
    return _lambda_query(params, ("RevisionId",))


def _lambda_reverse_query(params, extra=()):
    return _lambda_query(params, (*extra, "Marker", "MaxItems", "ReverseOrder"))


def _lambda_create(params):
    body = {"FunctionName": str(params["FunctionName"]).strip()}
    if _lambda_present(params, "Role"):
        body["Role"] = str(params["Role"]).strip()
    code = {}
    if _lambda_present(params, "ZipFile"):
        code["ZipFile"] = str(params["ZipFile"]).strip()
    elif _lambda_present(params, "ImageUri"):
        code["ImageUri"] = str(params["ImageUri"]).strip()
        body["PackageType"] = "Image"
    else:
        raise ValueError("ZipFile or ImageUri is required")
    body["Code"] = code
    for name in ("Runtime", "Handler", "Description"):
        if _lambda_present(params, name):
            body[name] = str(params[name]).strip()
    for name in ("MemorySize", "Timeout"):
        value = _int_param(name, params)
        if value is not None:
            body[name] = value
    if _lambda_present(params, "Architectures"):
        body["Architectures"] = _lambda_list(params["Architectures"])
    if "Environment" in params:
        body["Environment"] = {"Variables": _tag_pairs(params.get("Environment"))}
    if _lambda_bool(params, "Publish"):
        body["Publish"] = True
    if _lambda_bool(params, "Durable"):
        body["DurableConfig"] = {
            "Enabled": True,
            "ExecutionTimeout": _int_param("ExecutionTimeout", params) or 900,
        }
    return body


def _lambda_update_code(params):
    body = {}
    if _lambda_present(params, "ZipFile"):
        body["ZipFile"] = str(params["ZipFile"]).strip()
    elif _lambda_present(params, "ImageUri"):
        body["ImageUri"] = str(params["ImageUri"]).strip()
    else:
        raise ValueError("ZipFile or ImageUri is required")
    if _lambda_present(params, "Architectures"):
        body["Architectures"] = _lambda_list(params["Architectures"])
    publish = _lambda_bool(params, "Publish")
    if publish is not None:
        body["Publish"] = publish
    return body


def _lambda_update_configuration(params):
    body = {}
    if "Description" in params:
        body["Description"] = str(params.get("Description") or "")
    for name in ("Runtime", "Handler", "Role"):
        if _lambda_present(params, name):
            body[name] = str(params[name]).strip()
    for name in ("MemorySize", "Timeout"):
        value = _int_param(name, params)
        if value is not None:
            body[name] = value
    if _lambda_present(params, "EphemeralStorageSize"):
        body["EphemeralStorage"] = {"Size": _int_param("EphemeralStorageSize", params)}
    if "Environment" in params:
        body["Environment"] = {"Variables": _tag_pairs(params.get("Environment"))}
    if _lambda_present(params, "TracingMode"):
        body["TracingConfig"] = {"Mode": str(params["TracingMode"]).strip()}
    logging = {}
    if _lambda_present(params, "LogFormat"):
        logging["LogFormat"] = str(params["LogFormat"]).strip()
    if _lambda_present(params, "LogGroup"):
        logging["LogGroup"] = str(params["LogGroup"]).strip()
    if logging:
        body["LoggingConfig"] = logging
    if "SubnetIds" in params or "SecurityGroupIds" in params:
        body["VpcConfig"] = {
            "SubnetIds": _lambda_list(params.get("SubnetIds")),
            "SecurityGroupIds": _lambda_list(params.get("SecurityGroupIds")),
        }
    if "Layers" in params:
        body["Layers"] = _lambda_list(params.get("Layers"))
    if _lambda_present(params, "FileSystemConfigs"):
        body["FileSystemConfigs"] = json.loads(str(params["FileSystemConfigs"]))
    if "Durable" in params:
        body["DurableConfig"] = {
            "Enabled": bool(_lambda_bool(params, "Durable")),
            "ExecutionTimeout": _int_param("ExecutionTimeout", params) or 900,
        }
    if not body:
        raise ValueError("no configuration fields to update")
    return body


def _lambda_esm_update(params):
    body = {}
    for name in (
        "BatchSize",
        "MaximumBatchingWindowInSeconds",
        "MaximumRetryAttempts",
        "MaximumRecordAgeInSeconds",
        "ParallelizationFactor",
    ):
        value = _int_param(name, params)
        if value is not None:
            body[name] = value
    enabled = _lambda_bool(params, "Enabled")
    if enabled is not None:
        body["Enabled"] = enabled
    if _lambda_present(params, "FilterCriteria"):
        body["FilterCriteria"] = json.loads(str(params["FilterCriteria"]))
    if not body:
        raise ValueError("at least one event source setting is required")
    return body


def _lambda_event_invoke(params):
    body = {}
    for name in ("MaximumRetryAttempts", "MaximumEventAgeInSeconds"):
        value = _int_param(name, params)
        if value is not None:
            body[name] = value
    destinations = {}
    for name, key in (
        ("OnSuccessDestination", "OnSuccess"),
        ("OnFailureDestination", "OnFailure"),
    ):
        if _lambda_present(params, name):
            destinations[key] = {"Destination": str(params[name]).strip()}
    if destinations:
        body["DestinationConfig"] = destinations
    if not body:
        raise ValueError("at least one event invoke config setting is required")
    return body


def _lambda_layer_permission(params):
    body = {
        "StatementId": params["StatementId"],
        "Action": str(params.get("Action") or "lambda:GetLayerVersion"),
        "Principal": str(params.get("Principal") or "*"),
    }
    if _lambda_present(params, "OrganizationId"):
        body["OrganizationId"] = str(params["OrganizationId"]).strip()
    return body


def _lambda_layer_by_arn_query(params):
    return urlencode({"find": "LayerVersion", "Arn": str(params["Arn"]).strip()})


def _lambda_resource_policy(params):
    if not _lambda_present(params, "Policy"):
        raise ValueError("Policy is required")
    body = {"Policy": str(params["Policy"])}
    if _lambda_present(params, "RevisionId"):
        body["RevisionId"] = str(params["RevisionId"]).strip()
    return body


def _lambda_code_signing(params):
    if not _lambda_present(params, "CodeSigningConfigArn"):
        raise ValueError("CodeSigningConfigArn is required")
    return {"CodeSigningConfigArn": str(params["CodeSigningConfigArn"]).strip()}


def _lambda_recursion(params):
    value = str(params.get("RecursiveLoop") or "").strip()
    if value not in ("Allow", "Terminate"):
        raise ValueError("RecursiveLoop must be Allow or Terminate")
    return {"RecursiveLoop": value}


def _lambda_provisioned(params):
    value = _int_param("ProvisionedConcurrentExecutions", params)
    if value is None:
        raise ValueError("ProvisionedConcurrentExecutions is required")
    return {"ProvisionedConcurrentExecutions": value}


def _lambda_durable_state_query(params):
    return _lambda_query(params, ("CheckpointToken", "Marker", "MaxItems"))


def _lambda_durable_history_query(params):
    return _lambda_reverse_query(params, ("IncludeExecutionData",))


def _lambda_durable_list_query(params):
    query = _lambda_query(
        params,
        ("Qualifier", "Status", "DurableExecutionName", "StartedAfter", "StartedBefore"),
    )
    extra = _lambda_query(params, ("ReverseOrder", "Marker", "MaxItems"))
    return "&".join(part for part in (query, extra) if part)


def _lambda_checkpoint(params):
    text = str(params.get("Updates") or "[]").strip() or "[]"
    updates = json.loads(text)
    if not isinstance(updates, list):
        raise ValueError("Updates must be a JSON array")
    return {"CheckpointToken": params["CheckpointToken"], "Updates": updates}


def _lambda_durable_stop(params):
    body = {}
    for name in ("ErrorType", "ErrorMessage"):
        if _lambda_present(params, name):
            body[name] = str(params[name]).strip()
    return body


def _lambda_durable_callback_failure(params):
    body = {}
    for name in ("ErrorType", "ErrorMessage", "ErrorData"):
        if _lambda_present(params, name):
            body[name] = str(params[name]).strip()
    return body


def _lambda_callback_success(params, account, region, call, rest):
    target = "/2025-12-01/durable-execution-callbacks/{CallbackId}/succeed".format(**params)
    body = str(params.get("Result") or "")
    status, text = rest("lambda", account, region, "POST", target, body)
    return 200 <= status < 300, status, text


def _lambda_streaming_invoke(params, account, region, call, rest):
    target = (
        "/2015-03-31/functions/"
        + str(params["FunctionName"])
        + "/response-streaming-invocations"
    )
    status, text = rest(
        "lambda", account, region, "POST", target, str(params.get("Payload") or "{}")
    )
    return 200 <= status < 300, status, text


def _put_item(params):
    return {"TableName": params["TableName"], "Item": _attributes(_document(params, "ItemJson"))}


def _document(params, name):
    """A JSON textarea as an object; an empty box is an empty object."""
    text = str(params.get(name) or "").strip() or "{}"
    value = json.loads(text)
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be a JSON object")
    return value


def _typed(value):
    """A console value in DynamoDB's typed form: strings, numbers and booleans are enough for a form."""
    if isinstance(value, bool):
        return {"BOOL": value}
    if isinstance(value, (int, float)):
        return {"N": str(value)}
    return {"S": str(value)}


def _attributes(raw):
    return {name: _typed(value) for name, value in raw.items()}


def _key_body(params):
    return {
        "TableName": params["TableName"],
        "Key": _attributes(_document(params, "KeyJson")),
    }


def _delete_item(params):
    body = _key_body(params)
    body["ReturnValues"] = "ALL_OLD"
    return body


def _update_item(params):
    attributes = _document(params, "AttributesJson")
    if not attributes:
        raise ValueError("AttributesJson needs at least one attribute")
    names = {f"#a{index}": name for index, name in enumerate(attributes)}
    values = {f":a{index}": _typed(value) for index, value in enumerate(attributes.values())}
    body = _key_body(params)
    body["UpdateExpression"] = "SET " + ", ".join(
        f"{name} = {value}" for name, value in zip(names, values)
    )
    body["ExpressionAttributeNames"] = names
    body["ExpressionAttributeValues"] = values
    body["ReturnValues"] = "ALL_NEW"
    return body


def _ddb_query(params):
    attributes = _document(params, "KeyJson")
    if not attributes:
        raise ValueError("KeyJson needs at least one attribute")
    names = {f"#k{index}": name for index, name in enumerate(attributes)}
    values = {f":k{index}": _typed(value) for index, value in enumerate(attributes.values())}
    body = {
        "TableName": params["TableName"],
        "KeyConditionExpression": " AND ".join(
            f"{name} = {value}" for name, value in zip(names, values)
        ),
        "ExpressionAttributeNames": names,
        "ExpressionAttributeValues": values,
    }
    if str(params.get("Limit", "")).strip():
        body["Limit"] = int(params["Limit"])
    return body


def _batch_write(params):
    items = json.loads(params.get("ItemsJson") or "[]")
    keys = json.loads(params.get("DeleteKeysJson") or "[]")
    if not isinstance(items, list) or not isinstance(keys, list):
        raise ValueError("ItemsJson and DeleteKeysJson must be JSON arrays")
    requests = [{"PutRequest": {"Item": _attributes(item)}} for item in items]
    requests += [{"DeleteRequest": {"Key": _attributes(key)}} for key in keys]
    return {"RequestItems": {params["TableName"]: requests}}


def _enabled(params, name="Enabled"):
    return str(params.get(name, "")).strip().lower() in ("true", "1", "yes", "on")


def _time_to_live(params):
    specification = {"Enabled": _enabled(params)}
    if str(params.get("AttributeName", "")).strip():
        specification["AttributeName"] = params["AttributeName"]
    return {"TableName": params["TableName"], "TimeToLiveSpecification": specification}


def _continuous_backups(params):
    return {
        "TableName": params["TableName"],
        "PointInTimeRecoverySpecification": {
            "PointInTimeRecoveryEnabled": _enabled(params)
        },
    }


def _table_arn(params, account, region):
    return str(params.get("TableArn") or "").strip() or (
        f"arn:aws:dynamodb:{region}:{account}:table/{params['TableName']}"
    )


def _list_tags(params, account, region):
    return {"ResourceArn": _table_arn(params, account, region)}


def _tag_resource(params, account, region):
    body = {
        "ResourceArn": _table_arn(params, account, region),
        "Tags": [
            {"Key": key, "Value": str(value)}
            for key, value in _document(params, "TagsJson").items()
        ],
    }
    return body


def _untag_resource(params, account, region):
    keys = [key.strip() for key in str(params.get("TagKeys") or "").split(",") if key.strip()]
    return {"ResourceArn": _table_arn(params, account, region), "TagKeys": keys}


def _tagged(target, build):
    """A tag call whose body names the table's ARN, which only the account and region can build."""

    def run(params, account, region, call, s3):
        status, text = call(
            account, region, "dynamodb", target=target, body=build(params, account, region)
        )
        return 200 <= status < 300, status, text

    return run


def _create_table(params):
    partition = params.get("PartitionKey") or "pk"
    sort = str(params.get("SortKey") or "").strip()
    definitions = [
        {"AttributeName": partition, "AttributeType": params.get("PartitionKeyType") or "S"}
    ]
    schema = [{"AttributeName": partition, "KeyType": "HASH"}]
    if sort:
        definitions.append(
            {"AttributeName": sort, "AttributeType": params.get("SortKeyType") or "S"}
        )
        schema.append({"AttributeName": sort, "KeyType": "RANGE"})
    return {
        "TableName": params["TableName"],
        "BillingMode": "PAY_PER_REQUEST",
        "AttributeDefinitions": definitions,
        "KeySchema": schema,
    }


def _scan(params):
    body = {"TableName": params["TableName"]}
    if str(params.get("Limit", "")).strip():
        body["Limit"] = int(params["Limit"])
    return body


def _ecr_new_repository(params):
    """CreateRepository's optional half: mutability is upper-cased, scanning only when asked."""
    body = {"repositoryName": params["repositoryName"]}
    mutability = str(params.get("imageTagMutability", "")).strip().upper()
    if mutability:
        body["imageTagMutability"] = mutability
    if params.get("scanOnPush"):
        body["imageScanningConfiguration"] = {"scanOnPush": True}
    return body


def _ecr_image_ids(params):
    """List/Describe images: a comma-separated tag list, and a digest when the value carries a colon."""
    body = {"repositoryName": params["repositoryName"]}
    ids = []
    for value in str(params.get("imageIds", "")).split(","):
        value = value.strip()
        if not value:
            continue
        ids.append({"imageDigest": value} if ":" in value else {"imageTag": value})
    if ids:
        body["imageIds"] = ids
    return body


def _ecr_scanning_configuration(params):
    return {
        "repositoryName": params["repositoryName"],
        "imageScanningConfiguration": {"scanOnPush": bool(params.get("scanOnPush"))},
    }


def _ecr_mutability(params):
    return {
        "repositoryName": params["repositoryName"],
        "imageTagMutability": str(params.get("imageTagMutability", "MUTABLE")).strip().upper(),
    }


def _ecr_tag_list(text):
    """`key=value, key2=value2` from one form field, because a tag set is a list of objects."""
    tags = []
    for pair in str(text or "").split(","):
        key, _, value = pair.partition("=")
        key = key.strip()
        if key:
            tags.append({"Key": key, "Value": value.strip()})
    return tags


def _ecr_tags(operation):
    """The tag operations name the repository by ARN, which the page knows only as a name."""

    def run(params, account, region, call, s3):
        body = {
            "resourceArn": params.get("resourceArn")
            or f"arn:aws:ecr:{region}:{account}:repository/{params['repositoryName']}"
        }
        if operation == "TagResource":
            body["tags"] = _ecr_tag_list(params.get("tags"))
        if operation == "UntagResource":
            body["tagKeys"] = [
                key.strip()
                for key in str(params.get("tagKeys", "")).split(",")
                if key.strip()
            ]
        status, text = call(
            account,
            region,
            "ecr",
            target=f"AmazonEC2ContainerRegistry_V20150921.{operation}",
            body=body,
        )
        return status == 200, status, text

    return run


def _ecr_batch_delete(params):
    body = _ecr_image_ids(params)
    if not body.get("imageIds"):
        raise ValueError("at least one image tag or digest is required")
    return body


def _pass_state(params):
    return params.get("definition") or json.dumps(
        {"StartAt": "Done", "States": {"Done": {"Type": "Succeed"}}}
    )


ELASTICACHE_VERSION = "2015-02-02"
_EC_USAGE_FIELDS = {
    "DataStorageMaximum": "CacheUsageLimits.DataStorage.Maximum",
    "DataStorageMinimum": "CacheUsageLimits.DataStorage.Minimum",
    "DataStorageUnit": "CacheUsageLimits.DataStorage.Unit",
    "ECPUPerSecondMaximum": "CacheUsageLimits.ECPUPerSecond.Maximum",
    "ECPUPerSecondMinimum": "CacheUsageLimits.ECPUPerSecond.Minimum",
}


def _ec_csv(value):
    if isinstance(value, (list, tuple)):
        return [str(item).strip() for item in value if str(item).strip()]
    return [item.strip() for item in str(value or "").split(",") if item.strip()]


def _ec_numbered(name, values):
    return {f"{name}.member.{index}": value for index, value in enumerate(values, 1)}


def _ec_tag_fields(text):
    """Tags as numbered Query members from key=value pairs, a JSON object or a tag list."""
    if isinstance(text, dict):
        pairs = [(str(key), str(value)) for key, value in text.items()]
    elif isinstance(text, list):
        pairs = [
            (str(item.get("Key", "")), str(item.get("Value", "")))
            for item in text
            if isinstance(item, dict)
        ]
    else:
        raw = str(text or "").strip()
        if raw.startswith(("{", "[")):
            return _ec_tag_fields(json.loads(raw))
        pairs = []
        for part in re.split(r"[,\n]", raw):
            key, sep, value = part.partition("=")
            if sep and key.strip():
                pairs.append((key.strip(), value.strip()))
    out = {}
    for index, (key, value) in enumerate(((k, v) for k, v in pairs if k), 1):
        out[f"Tags.member.{index}.Key"] = key
        out[f"Tags.member.{index}.Value"] = value
    return out


def _ec_parameter_fields(text):
    """ParameterNameValues.ParameterNameValue.N.* from name=value pairs or JSON."""
    if isinstance(text, dict):
        items = [(str(key), str(value)) for key, value in text.items()]
    elif isinstance(text, list):
        items = []
        for entry in text:
            if isinstance(entry, dict):
                name = entry.get("ParameterName") or entry.get("name")
                value = entry.get("ParameterValue", entry.get("value", ""))
                if name:
                    items.append((str(name), str(value)))
    else:
        raw = str(text or "").strip()
        if raw.startswith(("{", "[")):
            return _ec_parameter_fields(json.loads(raw))
        items = []
        for part in re.split(r"[,\n]", raw):
            name, sep, value = part.partition("=")
            if sep and name.strip():
                items.append((name.strip(), value.strip()))
    out = {}
    for index, (name, value) in enumerate(items, 1):
        base = f"ParameterNameValues.ParameterNameValue.{index}"
        out[f"{base}.ParameterName"] = name
        out[f"{base}.ParameterValue"] = value
    return out


def _ec_node_group_fields(text):
    """NodeGroupConfiguration.member.N.* from a JSON list of node group configurations."""
    raw = text
    if isinstance(raw, str):
        raw = raw.strip()
        if not raw:
            return {}
        raw = json.loads(raw)
    if not isinstance(raw, list):
        raise ValueError("NodeGroupConfiguration must be a JSON array")
    out = {}
    for index, config in enumerate(raw, 1):
        if not isinstance(config, dict):
            continue
        base = f"NodeGroupConfiguration.member.{index}"
        for key in ("NodeGroupId", "Slots", "ReplicaCount", "PrimaryAvailabilityZone"):
            value = config.get(key)
            if value not in (None, ""):
                out[f"{base}.{key}"] = str(value)
        zones = config.get("ReplicaAvailabilityZones") or []
        if isinstance(zones, str):
            zones = _ec_csv(zones)
        for zone_index, zone in enumerate(zones, 1):
            out[f"{base}.ReplicaAvailabilityZones.member.{zone_index}"] = str(zone)
    return out


def _ec_usage_fields(params):
    out = {}
    for field_name, target in _EC_USAGE_FIELDS.items():
        value = str(params.get(field_name, "")).strip()
        if value:
            out[target] = value
    return out


def _ec_auth_fields(params):
    out = {}
    mode = str(params.get("AuthenticationMode") or "").strip().lower()
    passwords = [
        item.strip()
        for item in re.split(r"[,\n]", str(params.get("Passwords") or ""))
        if item.strip()
    ]
    if mode in ("iam", "password", "no-password-required"):
        out["AuthenticationMode.Type"] = mode
    elif str(params.get("NoPasswordRequired") or "").strip().lower() == "true":
        out["AuthenticationMode.Type"] = "no-password-required"
    elif passwords:
        out["AuthenticationMode.Type"] = "password"
    for index, password in enumerate(passwords, 1):
        out[f"AuthenticationMode.Passwords.member.{index}"] = password
    return out


def _ec_transform(*, lists=(), tags=False, tag_keys=False, parameters=False,
                  node_groups=False, usage=False, auth=False):
    """Numbered Query-API fields from the console's flat form fields."""
    dropped = set(lists)
    if tags:
        dropped.add("Tags")
    if tag_keys:
        dropped.add("TagKeys")
    if parameters:
        dropped.add("ParameterNameValues")
    if node_groups:
        dropped.add("NodeGroupConfiguration")
    if usage:
        dropped.update(_EC_USAGE_FIELDS)
    if auth:
        dropped.update(("AuthenticationMode", "Passwords"))

    def run(params):
        out = {key: value for key, value in params.items() if key not in dropped}
        for name in lists:
            if name in params:
                out.update(_ec_numbered(name, _ec_csv(params[name])))
        if tags and "Tags" in params:
            out.update(_ec_tag_fields(params["Tags"]))
        if tag_keys and "TagKeys" in params:
            out.update(_ec_numbered("TagKeys", _ec_csv(params["TagKeys"])))
        if parameters and "ParameterNameValues" in params:
            out.update(_ec_parameter_fields(params["ParameterNameValues"]))
        if node_groups and "NodeGroupConfiguration" in params:
            out.update(_ec_node_group_fields(params["NodeGroupConfiguration"]))
        if usage:
            out.update(_ec_usage_fields(params))
        if auth:
            out.update(_ec_auth_fields(params))
        return out

    return run


# --- DynamoDB console builders: every operation the emulator implements. ---

DDB_TYPED = {"S", "N", "B", "BOOL", "NULL", "SS", "NS", "BS", "L", "M"}


def _ddb_bool(value, default=False):
    if isinstance(value, bool):
        return value
    if value is None:
        return default
    text = str(value).strip().lower()
    if not text:
        return default
    return text in ("true", "1", "yes", "on")


def _ddb_int(params, name, default=None):
    raw = params.get(name)
    if raw is None or str(raw).strip() == "":
        return default
    return int(raw)


def _ddb_json_param(params, name, default=None):
    raw = params.get(name)
    if raw is None:
        return default
    if isinstance(raw, (dict, list)):
        return raw
    text = str(raw).strip()
    if not text:
        return default
    return json.loads(text)


def _ddb_dict_param(params, name, default=None):
    value = _ddb_json_param(params, name, default if default is not None else {})
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise ValueError(f"{name} must be a JSON object")
    return value


def _ddb_list_param(params, name, default=None):
    value = _ddb_json_param(params, name, default if default is not None else [])
    if value is None:
        return []
    if not isinstance(value, list):
        raise ValueError(f"{name} must be a JSON array")
    return value


def _ddb_typed_map(raw):
    if isinstance(raw, dict) and raw and all(
        isinstance(value, dict) and value and set(value) <= DDB_TYPED
        for value in raw.values()
    ):
        return raw
    if not isinstance(raw, dict):
        raise ValueError("each key and item must be a JSON object")
    return _attributes(raw)


def _ddb_tag_list(value):
    if value is None:
        return []
    if isinstance(value, str):
        value = json.loads(value) if value.strip() else {}
    if isinstance(value, dict):
        return [{"Key": str(key), "Value": str(item)} for key, item in value.items()]
    if isinstance(value, list):
        return value
    raise ValueError("TagsJson must be a JSON object or array")


def _ddb_resource_arn(params, account, region):
    arn = str(params.get("ResourceArn") or params.get("TableArn") or "").strip()
    if arn:
        return arn
    name = str(params.get("TableName") or "").strip()
    if not name:
        raise ValueError("TableName or ResourceArn is required")
    return f"arn:aws:dynamodb:{region}:{account}:table/{name}"


def _ddb_policy_text(params):
    raw = params.get("Policy")
    if raw is None or str(raw).strip() == "":
        raw = params.get("PolicyJson")
    if isinstance(raw, (dict, list)):
        return json.dumps(raw)
    text = str(raw or "").strip()
    if not text:
        raise ValueError("Policy is required")
    return text


def _ddb_key_defs(params):
    partition = str(params.get("PartitionKey") or "pk").strip()
    ptype = str(params.get("PartitionKeyType") or "S").upper()
    sort = str(params.get("SortKey") or "").strip()
    stype = str(params.get("SortKeyType") or "S").upper()
    definitions = [{"AttributeName": partition, "AttributeType": ptype}]
    schema = [{"AttributeName": partition, "KeyType": "HASH"}]
    if sort:
        definitions.append({"AttributeName": sort, "AttributeType": stype})
        schema.append({"AttributeName": sort, "KeyType": "RANGE"})
    known = {entry["AttributeName"] for entry in definitions}
    for extra in _ddb_list_param(params, "AttributeDefinitionsJson"):
        if not isinstance(extra, dict) or not extra.get("AttributeName"):
            raise ValueError(
                "AttributeDefinitionsJson entries need AttributeName and AttributeType"
            )
        if extra["AttributeName"] not in known:
            definitions.append(extra)
            known.add(extra["AttributeName"])
    return definitions, schema


def _ddb_sse_spec(params):
    sse_type = str(params.get("SSEType") or "").strip().upper()
    key_id = str(params.get("KMSMasterKeyId") or params.get("SSEKmsKeyId") or "").strip()
    if "SSEEnabled" in params or sse_type or key_id:
        enabled = _ddb_bool(params.get("SSEEnabled"), True) if "SSEEnabled" in params else True
        spec = {"Enabled": enabled}
        if sse_type and sse_type not in ("AWS_OWNED", "NONE"):
            spec["SSEType"] = sse_type
        if key_id:
            spec["KMSMasterKeyId"] = key_id
        return spec
    return None


def _ddb_stream_spec(params):
    if "StreamEnabled" in params or str(params.get("StreamViewType") or "").strip():
        enabled = _ddb_bool(
            params.get("StreamEnabled"),
            bool(str(params.get("StreamViewType") or "").strip()),
        )
        spec = {"StreamEnabled": enabled}
        if str(params.get("StreamViewType") or "").strip():
            spec["StreamViewType"] = str(params["StreamViewType"]).strip().upper()
        return spec
    return None


def _ddb_throughput_limits(params):
    body = {}
    on_demand = {}
    read_units = _ddb_int(params, "OnDemandMaxRead")
    write_units = _ddb_int(params, "OnDemandMaxWrite")
    if read_units is not None:
        on_demand["MaxReadRequestUnits"] = read_units
    if write_units is not None:
        on_demand["MaxWriteRequestUnits"] = write_units
    if on_demand:
        body["OnDemandThroughput"] = on_demand
    warm = {}
    warm_read = _ddb_int(params, "WarmReadUnitsPerSecond")
    warm_write = _ddb_int(params, "WarmWriteUnitsPerSecond")
    if warm_read is not None:
        warm["ReadUnitsPerSecond"] = warm_read
    if warm_write is not None:
        warm["WriteUnitsPerSecond"] = warm_write
    if warm:
        body["WarmThroughput"] = warm
    return body


def _ddb_create_body(params):
    if str(params.get("CreateJson") or "").strip():
        body = dict(_ddb_dict_param(params, "CreateJson"))
        if str(params.get("TableName") or "").strip():
            body["TableName"] = params["TableName"]
        return body
    if not str(params.get("TableName") or "").strip():
        raise ValueError("TableName is required")
    definitions, schema = _ddb_key_defs(params)
    billing = str(params.get("BillingMode") or "PAY_PER_REQUEST").strip().upper()
    body = {
        "TableName": str(params["TableName"]).strip(),
        "AttributeDefinitions": definitions,
        "KeySchema": schema,
        "BillingMode": billing,
    }
    if billing == "PROVISIONED":
        body["ProvisionedThroughput"] = {
            "ReadCapacityUnits": _ddb_int(params, "ReadCapacityUnits", 5),
            "WriteCapacityUnits": _ddb_int(params, "WriteCapacityUnits", 5),
        }
    if str(params.get("TableClass") or "").strip():
        body["TableClass"] = str(params["TableClass"]).strip()
    if "DeletionProtectionEnabled" in params or "DeletionProtection" in params:
        raw = (
            params["DeletionProtectionEnabled"]
            if "DeletionProtectionEnabled" in params
            else params["DeletionProtection"]
        )
        body["DeletionProtectionEnabled"] = _ddb_bool(raw)
    sse = _ddb_sse_spec(params)
    if sse is not None:
        body["SSESpecification"] = sse
    stream = _ddb_stream_spec(params)
    if stream is not None:
        body["StreamSpecification"] = stream
    body.update(_ddb_throughput_limits(params))
    for field_name, param_name in (
        ("GlobalSecondaryIndexes", "GlobalSecondaryIndexesJson"),
        ("LocalSecondaryIndexes", "LocalSecondaryIndexesJson"),
        ("VectorIndexes", "VectorIndexesJson"),
    ):
        entries = _ddb_list_param(params, param_name)
        if entries:
            body[field_name] = entries
    tags = _ddb_tag_list(params.get("TagsJson"))
    if tags:
        body["Tags"] = tags
    policy = params.get("ResourcePolicy")
    if str(policy or "").strip():
        body["ResourcePolicy"] = policy if isinstance(policy, str) else json.dumps(policy)
    return body


def _create_table(params):
    return _ddb_create_body(params)


def _update_table(params):
    if str(params.get("UpdateJson") or "").strip():
        body = dict(_ddb_dict_param(params, "UpdateJson"))
        if str(params.get("TableName") or "").strip():
            body["TableName"] = params["TableName"]
        return body
    if not str(params.get("TableName") or "").strip():
        raise ValueError("TableName is required")
    body = {"TableName": str(params["TableName"]).strip()}
    billing = str(params.get("BillingMode") or "").strip().upper()
    if billing:
        body["BillingMode"] = billing
    read_units = _ddb_int(params, "ReadCapacityUnits")
    write_units = _ddb_int(params, "WriteCapacityUnits")
    if read_units is not None or write_units is not None:
        if billing == "PAY_PER_REQUEST":
            raise ValueError("ProvisionedThroughput cannot be set with PAY_PER_REQUEST")
        body["ProvisionedThroughput"] = {
            "ReadCapacityUnits": read_units if read_units is not None else 5,
            "WriteCapacityUnits": write_units if write_units is not None else 5,
        }
    if str(params.get("TableClass") or "").strip():
        body["TableClass"] = str(params["TableClass"]).strip()
    if "DeletionProtectionEnabled" in params or "DeletionProtection" in params:
        raw = (
            params["DeletionProtectionEnabled"]
            if "DeletionProtectionEnabled" in params
            else params["DeletionProtection"]
        )
        body["DeletionProtectionEnabled"] = _ddb_bool(raw)
    sse = _ddb_sse_spec(params)
    if sse is not None:
        body["SSESpecification"] = sse
    stream = _ddb_stream_spec(params)
    if stream is not None:
        body["StreamSpecification"] = stream
    body.update(_ddb_throughput_limits(params))
    for field_name, param_name in (
        ("AttributeDefinitions", "AttributeDefinitionsJson"),
        ("GlobalSecondaryIndexUpdates", "GlobalSecondaryIndexUpdatesJson"),
        ("VectorIndexUpdates", "VectorIndexUpdatesJson"),
        ("ReplicaUpdates", "ReplicaUpdatesJson"),
    ):
        entries = _ddb_list_param(params, param_name)
        if entries:
            body[field_name] = entries
    return body


def _batch_get(params):
    if str(params.get("RequestItemsJson") or "").strip():
        return {"RequestItems": _ddb_dict_param(params, "RequestItemsJson")}
    name = str(params.get("TableName") or "").strip()
    if not name:
        raise ValueError("TableName is required")
    raw_keys = _ddb_json_param(params, "KeysJson", None)
    if raw_keys is None:
        raise ValueError("KeysJson is required")
    if not isinstance(raw_keys, list):
        raise ValueError("KeysJson must be a JSON array")
    entry = {"Keys": [_ddb_typed_map(key) for key in raw_keys]}
    if str(params.get("ProjectionExpression") or "").strip():
        entry["ProjectionExpression"] = params["ProjectionExpression"]
    if str(params.get("ExpressionAttributeNamesJson") or "").strip():
        entry["ExpressionAttributeNames"] = _ddb_dict_param(
            params, "ExpressionAttributeNamesJson"
        )
    if str(params.get("ExpressionAttributeValuesJson") or "").strip():
        entry["ExpressionAttributeValues"] = _ddb_dict_param(
            params, "ExpressionAttributeValuesJson"
        )
    body = {"RequestItems": {name: entry}}
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    return body


def _transact_write(params):
    items = _ddb_list_param(params, "TransactItemsJson")
    if not items:
        raise ValueError("TransactItemsJson needs at least one item")
    body = {"TransactItems": items}
    if str(params.get("ClientRequestToken") or "").strip():
        body["ClientRequestToken"] = params["ClientRequestToken"]
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    return body


def _transact_get(params):
    items = _ddb_list_param(params, "TransactItemsJson")
    if not items:
        raise ValueError("TransactItemsJson needs at least one item")
    body = {"TransactItems": items}
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    return body


def _kinesis_destination(params, update=False):
    table = str(params.get("TableName") or "").strip()
    stream = str(params.get("StreamArn") or "").strip()
    if not table:
        raise ValueError("TableName is required")
    if not stream:
        raise ValueError("StreamArn is required")
    body = {"TableName": table, "StreamArn": stream}
    precision = str(params.get("Precision") or "").strip().upper()
    if precision:
        key = "UpdateKinesisStreamingConfiguration" if update else "EnableKinesisStreamingConfiguration"
        body[key] = {"ApproximateCreationDateTimePrecision": precision}
    return body


def _contributor_insights_update(params):
    table = str(params.get("TableName") or "").strip()
    action = str(params.get("Action") or "").strip().upper()
    if not table:
        raise ValueError("TableName is required")
    if action not in ("ENABLE", "DISABLE"):
        raise ValueError("Action must be ENABLE or DISABLE")
    body = {"TableName": table, "ContributorInsightsAction": action}
    for name in ("IndexName", "ContributorInsightsMode"):
        if str(params.get(name) or "").strip():
            body[name] = str(params[name]).strip()
    return body


def _contributor_insights_describe(params):
    table = str(params.get("TableName") or "").strip()
    if not table:
        raise ValueError("TableName is required")
    body = {"TableName": table}
    if str(params.get("IndexName") or "").strip():
        body["IndexName"] = str(params["IndexName"]).strip()
    return body


def _contributor_insights_list(params):
    body = {}
    if str(params.get("TableName") or "").strip():
        body["TableName"] = str(params["TableName"]).strip()
    max_results = _ddb_int(params, "MaxResults")
    if max_results is not None:
        body["MaxResults"] = max_results
    if str(params.get("NextToken") or "").strip():
        body["NextToken"] = params["NextToken"]
    return body


def _resource_policy_put(params, account, region):
    body = {
        "ResourceArn": _ddb_resource_arn(params, account, region),
        "Policy": _ddb_policy_text(params),
    }
    if str(params.get("ExpectedRevisionId") or "").strip():
        body["ExpectedRevisionId"] = params["ExpectedRevisionId"]
    return body


def _resource_policy_read(params, account, region):
    body = {"ResourceArn": _ddb_resource_arn(params, account, region)}
    if str(params.get("ExpectedRevisionId") or "").strip():
        body["ExpectedRevisionId"] = params["ExpectedRevisionId"]
    return body


def _resource_policy_get(params, account, region):
    return {"ResourceArn": _ddb_resource_arn(params, account, region)}


def _resource_policy_delete(params, account, region):
    body = {"ResourceArn": _ddb_resource_arn(params, account, region)}
    if str(params.get("ExpectedRevisionId") or "").strip():
        body["ExpectedRevisionId"] = params["ExpectedRevisionId"]
    return body


def _export_create(params, account, region):
    table_arn = _ddb_resource_arn(params, account, region)
    bucket = str(params.get("S3Bucket") or "").strip()
    if not bucket:
        raise ValueError("S3Bucket is required")
    body = {
        "TableArn": table_arn,
        "S3Bucket": bucket,
        "ExportFormat": str(params.get("ExportFormat") or "DYNAMODB_JSON").strip().upper(),
    }
    for source, target in (
        ("S3Prefix", "S3Prefix"),
        ("S3BucketOwner", "S3BucketOwner"),
        ("S3SseAlgorithm", "S3SseAlgorithm"),
        ("S3SseKmsKeyId", "S3SseKmsKeyId"),
        ("ExportTime", "ExportTime"),
        ("ClientToken", "ClientToken"),
    ):
        value = params.get(source)
        if value is not None and str(value).strip() != "":
            body[target] = value
    if str(params.get("ExportType") or "").strip():
        body["ExportType"] = str(params["ExportType"]).strip().upper()
    return body


def _export_list(params, account, region):
    body = {}
    if str(params.get("TableName") or "").strip() or str(params.get("TableArn") or "").strip():
        body["TableArn"] = _ddb_resource_arn(params, account, region)
    max_results = _ddb_int(params, "MaxResults")
    if max_results is not None:
        body["MaxResults"] = max_results
    if str(params.get("NextToken") or "").strip():
        body["NextToken"] = params["NextToken"]
    return body


def _import_table_body(params):
    bucket = str(params.get("S3Bucket") or "").strip()
    if not bucket:
        raise ValueError("S3Bucket is required")
    source = {"S3Bucket": bucket}
    for name in ("S3KeyPrefix", "S3BucketOwner"):
        if str(params.get(name) or "").strip():
            source[name] = str(params[name]).strip()
    if str(params.get("TableCreationParametersJson") or "").strip():
        table_params = _ddb_dict_param(params, "TableCreationParametersJson")
    else:
        table_params = _ddb_create_body(params)
    body = {
        "S3BucketSource": source,
        "InputFormat": str(params.get("InputFormat") or "DYNAMODB_JSON").strip().upper(),
        "TableCreationParameters": table_params,
    }
    if str(params.get("InputCompressionType") or "").strip():
        body["InputCompressionType"] = str(params["InputCompressionType"]).strip().upper()
    if str(params.get("InputFormatOptionsJson") or "").strip():
        body["InputFormatOptions"] = _ddb_dict_param(params, "InputFormatOptionsJson")
    if str(params.get("ClientToken") or "").strip():
        body["ClientToken"] = params["ClientToken"]
    return body


def _import_list(params, account, region):
    body = {}
    if str(params.get("TableName") or "").strip() or str(params.get("TableArn") or "").strip():
        body["TableArn"] = _ddb_resource_arn(params, account, region)
    page_size = _ddb_int(params, "PageSize")
    if page_size is not None:
        body["PageSize"] = page_size
    if str(params.get("NextToken") or "").strip():
        body["NextToken"] = params["NextToken"]
    return body


def _backup_list(params):
    body = {}
    if str(params.get("TableName") or "").strip():
        body["TableName"] = str(params["TableName"]).strip()
    limit = _ddb_int(params, "Limit")
    if limit is not None:
        body["Limit"] = limit
    if str(params.get("ExclusiveStartBackupArn") or "").strip():
        body["ExclusiveStartBackupArn"] = params["ExclusiveStartBackupArn"]
    return body


def _restore_backup(params):
    target = str(params.get("TargetTableName") or "").strip()
    arn = str(params.get("BackupArn") or "").strip()
    if not target:
        raise ValueError("TargetTableName is required")
    if not arn:
        raise ValueError("BackupArn is required")
    body = {"TargetTableName": target, "BackupArn": arn}
    if str(params.get("BillingModeOverride") or "").strip():
        body["BillingModeOverride"] = str(params["BillingModeOverride"]).strip().upper()
    for field_name, param_name in (
        ("GlobalSecondaryIndexOverride", "GlobalSecondaryIndexOverrideJson"),
        ("LocalSecondaryIndexOverride", "LocalSecondaryIndexOverrideJson"),
        ("VectorIndexOverride", "VectorIndexOverrideJson"),
    ):
        if str(params.get(param_name) or "").strip():
            body[field_name] = _ddb_list_param(params, param_name)
    return body


def _restore_pitr(params):
    target = str(params.get("TargetTableName") or "").strip()
    if not target:
        raise ValueError("TargetTableName is required")
    body = {"TargetTableName": target}
    if str(params.get("SourceTableName") or "").strip():
        body["SourceTableName"] = str(params["SourceTableName"]).strip()
    elif str(params.get("SourceTableArn") or "").strip():
        body["SourceTableArn"] = str(params["SourceTableArn"]).strip()
    else:
        raise ValueError("SourceTableName or SourceTableArn is required")
    if "UseLatestRestorableTime" in params:
        body["UseLatestRestorableTime"] = _ddb_bool(params.get("UseLatestRestorableTime"))
    if params.get("RestoreDateTime") is not None and str(params.get("RestoreDateTime")).strip():
        body["RestoreDateTime"] = params["RestoreDateTime"]
    if str(params.get("BillingModeOverride") or "").strip():
        body["BillingModeOverride"] = str(params["BillingModeOverride"]).strip().upper()
    return body


def _partiql_statement(params):
    statement = str(params.get("Statement") or "").strip()
    if not statement:
        raise ValueError("Statement is required")
    body = {"Statement": statement}
    raw_params = _ddb_json_param(params, "ParametersJson", None)
    if raw_params is not None:
        if not isinstance(raw_params, list):
            raise ValueError("ParametersJson must be a JSON array")
        converted = []
        for entry in raw_params:
            if isinstance(entry, dict) and entry and set(entry) <= DDB_TYPED:
                converted.append(entry)
            else:
                converted.append(_typed(entry))
        body["Parameters"] = converted
    limit = _ddb_int(params, "Limit")
    if limit is not None:
        body["Limit"] = limit
    if "ConsistentRead" in params:
        body["ConsistentRead"] = _ddb_bool(params.get("ConsistentRead"))
    if str(params.get("NextToken") or "").strip():
        body["NextToken"] = params["NextToken"]
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    if str(params.get("ReturnValuesOnConditionCheckFailure") or "").strip():
        body["ReturnValuesOnConditionCheckFailure"] = params[
            "ReturnValuesOnConditionCheckFailure"
        ]
    return body


def _partiql_batch(params):
    raw = _ddb_list_param(params, "StatementsJson")
    if not raw:
        raise ValueError("StatementsJson needs at least one statement")
    statements = []
    for entry in raw:
        if isinstance(entry, str):
            statements.append({"Statement": entry})
        elif isinstance(entry, dict):
            statements.append(entry)
        else:
            raise ValueError("each statement must be an object or a string")
    body = {"Statements": statements}
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    return body


def _partiql_transaction(params):
    raw = _ddb_list_param(params, "TransactStatementsJson")
    if not raw:
        raise ValueError("TransactStatementsJson needs at least one statement")
    statements = []
    for entry in raw:
        if isinstance(entry, str):
            statements.append({"Statement": entry})
        elif isinstance(entry, dict):
            statements.append(entry)
        else:
            raise ValueError("each statement must be an object or a string")
    body = {"TransactStatements": statements}
    if str(params.get("ClientRequestToken") or "").strip():
        body["ClientRequestToken"] = params["ClientRequestToken"]
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    return body


def _ddb_call(target, build):
    def run(params, account, region, call, s3):
        status, text = call(
            account, region, "dynamodb", target=target, body=build(params, account, region)
        )
        return 200 <= status < 300, status, text

    return run


def _ec_query(action, names=(), **kwargs):
    return _query(
        "elasticache",
        action,
        version=ELASTICACHE_VERSION,
        names=names,
        **kwargs,
    )


def _ddb_filters(body, params):
    for key, param in (
        ("ExpressionAttributeNames", "ExpressionAttributeNamesJson"),
        ("ExpressionAttributeValues", "ExpressionAttributeValuesJson"),
    ):
        if str(params.get(param) or "").strip():
            body[key] = _ddb_dict_param(params, param)
    if str(params.get("ProjectionExpression") or "").strip():
        body["ProjectionExpression"] = params["ProjectionExpression"]
    if str(params.get("FilterExpression") or "").strip():
        body["FilterExpression"] = params["FilterExpression"]
    if str(params.get("Select") or "").strip():
        body["Select"] = str(params["Select"]).strip().upper()
    if "ConsistentRead" in params:
        body["ConsistentRead"] = _ddb_bool(params.get("ConsistentRead"))
    return body


def _ddb_read_start(body, params):
    if str(params.get("IndexName") or "").strip():
        body["IndexName"] = str(params["IndexName"]).strip()
    limit = _ddb_int(params, "Limit")
    if limit is not None:
        body["Limit"] = limit
    if str(params.get("ExclusiveStartKeyJson") or "").strip():
        body["ExclusiveStartKey"] = _ddb_typed_map(
            _ddb_dict_param(params, "ExclusiveStartKeyJson")
        )
    return _ddb_filters(body, params)


def _ddb_query(params):
    name = str(params.get("TableName") or "").strip()
    if not name:
        raise ValueError("TableName is required")
    body = {"TableName": name}
    if str(params.get("KeyConditionExpression") or "").strip():
        body["KeyConditionExpression"] = params["KeyConditionExpression"]
    else:
        attributes = _document(params, "KeyJson")
        if not attributes:
            raise ValueError("KeyJson needs at least one attribute")
        names = {f"#k{index}": key for index, key in enumerate(attributes)}
        values = {
            f":k{index}": _typed(value) for index, value in enumerate(attributes.values())
        }
        body["KeyConditionExpression"] = " AND ".join(
            f"{key_name} = {value_name}"
            for key_name, value_name in zip(names, values)
        )
        body["ExpressionAttributeNames"] = names
        body["ExpressionAttributeValues"] = values
    _ddb_read_start(body, params)
    if "ScanIndexForward" in params:
        body["ScanIndexForward"] = _ddb_bool(params.get("ScanIndexForward"), True)
    return body


def _scan(params):
    name = str(params.get("TableName") or "").strip()
    if not name:
        raise ValueError("TableName is required")
    body = {"TableName": name}
    return _ddb_read_start(body, params)


def _search_vectors(params):
    table = str(params.get("TableName") or "").strip()
    index = str(params.get("IndexName") or "").strip()
    if not table:
        raise ValueError("TableName is required")
    if not index:
        raise ValueError("IndexName is required")
    raw = _ddb_json_param(params, "SearchVectorJson", None)
    if raw is None:
        raw = _ddb_json_param(params, "SearchVector", None)
    if not isinstance(raw, list) or not raw:
        raise ValueError("SearchVectorJson must be a non-empty JSON array")
    vector = []
    for entry in raw:
        if isinstance(entry, dict) and entry.get("N") is not None:
            vector.append({"N": str(entry["N"])})
        elif isinstance(entry, (int, float)) and not isinstance(entry, bool):
            vector.append({"N": str(entry)})
        else:
            raise ValueError("SearchVectorJson entries must be numbers or {N: ...} objects")
    body = {
        "TableName": table,
        "IndexName": index,
        "TopK": _ddb_int(params, "TopK", 10),
        "SearchVector": vector,
    }
    if str(params.get("SearchConditionExpression") or "").strip():
        body["SearchConditionExpression"] = params["SearchConditionExpression"]
    if str(params.get("ExpressionAttributeNamesJson") or "").strip():
        body["ExpressionAttributeNames"] = _ddb_dict_param(
            params, "ExpressionAttributeNamesJson"
        )
    if str(params.get("ExpressionAttributeValuesJson") or "").strip():
        body["ExpressionAttributeValues"] = _ddb_dict_param(
            params, "ExpressionAttributeValuesJson"
        )
    if str(params.get("ProjectionExpression") or "").strip():
        body["ProjectionExpression"] = params["ProjectionExpression"]
    if str(params.get("ReturnConsumedCapacity") or "").strip():
        body["ReturnConsumedCapacity"] = params["ReturnConsumedCapacity"]
    return body


def _ecr_text(params, name):
    return str(params.get(name) or "").strip()


def _ecr_ptc_params(params, updating=False):
    body = {}
    for name in (
        "ecrRepositoryPrefix",
        "upstreamRegistryUrl",
        "upstreamRegistry",
        "credentialArn",
        "customRoleArn",
        "upstreamRepositoryPrefix",
    ):
        value = _ecr_text(params, name)
        if value:
            body[name] = value
    return body


def _ecr_rct_params(params, updating=False):
    body = {"prefix": params["prefix"]}
    applied = [
        part.strip().upper()
        for part in _ecr_text(params, "appliedFor").split(",")
        if part.strip()
    ]
    if applied or not updating:
        body["appliedFor"] = applied or ["REPLICATION"]
    for name in ("description", "repositoryPolicy", "lifecyclePolicy", "customRoleArn"):
        value = _ecr_text(params, name)
        if value:
            body[name] = value
    mutability = _ecr_text(params, "imageTagMutability").upper()
    if mutability:
        body["imageTagMutability"] = mutability
    encryption = _ecr_text(params, "encryptionType").upper()
    if encryption:
        body["encryptionConfiguration"] = {"encryptionType": encryption}
    return body


def _ecr_registry_policy(params):
    return {"policyText": params["policyText"]}


def _rest_child(service, method, path, build=None, quote_params=(), query=(), list_query=(), ok=(200, 201, 204)):
    """A REST/JSON child API call (S3 Tables, S3 Files): path placeholders are URL-encoded whole."""

    def run(params, account, region, call, rest):
        values = {
            name: quote(str(params.get(name, "")), safe="") for name in quote_params
        }
        target = path.format(**values)
        pieces = []
        for name in query:
            value = str(params.get(name) or "").strip()
            if value:
                pieces.append(f"{quote(name)}={quote(value)}")
        for name in list_query:
            for item in str(params.get(name) or "").split(","):
                if item.strip():
                    pieces.append(f"{quote(name)}={quote(item.strip())}")
        if pieces:
            target = target + ("&" if "?" in target else "?") + "&".join(pieces)
        payload = build(params) if build else {}
        body = json.dumps(payload) if payload else ""
        status, text = rest(service, account, region, method, target, body)
        return status in ok, status, text

    return run


def _s3tables_bucket_body(params):
    body = {"name": params["name"]}
    if _ecr_text(params, "encryptionType"):
        body["encryptionConfiguration"] = {
            "sseAlgorithm": _ecr_text(params, "encryptionType")
        }
    if _ecr_text(params, "storageClass"):
        body["storageClassConfiguration"] = {
            "storageClass": _ecr_text(params, "storageClass")
        }
    return body


def _s3tables_namespace_body(params):
    return {"namespace": [params["namespace"]]}


def _s3tables_table_body(params):
    body = {"name": params["name"], "format": _ecr_text(params, "format") or "ICEBERG"}
    return body


def _s3tables_encryption_body(params):
    body = {"encryptionConfiguration": {"sseAlgorithm": params["sseAlgorithm"]}}
    if _ecr_text(params, "kmsKeyArn"):
        body["encryptionConfiguration"]["kmsKeyArn"] = params["kmsKeyArn"]
    return body


def _s3tables_storage_body(params):
    return {"storageClassConfiguration": {"storageClass": params["storageClass"]}}


def _s3tables_policy_body(params):
    return {"resourcePolicy": params["resourcePolicy"]}


def _s3tables_maintenance_body(params):
    value = json.loads(params.get("valueJson") or "{}")
    return {"value": value}



def _s3tables_rename_body(params):
    body = {"newName": params["newName"]}
    if _ecr_text(params, "newNamespaceName"):
        body["newNamespaceName"] = params["newNamespaceName"]
    if _ecr_text(params, "versionToken"):
        body["versionToken"] = params["versionToken"]
    return body


def _s3tables_tag_body(params):
    return {
        "tags": {
            key.strip(): value.strip()
            for key, _, value in (
                pair.partition("=")
                for pair in str(params.get("tags") or "").split(",")
                if pair.strip()
            )
            if key.strip()
        }
    }


def _s3files_file_system_body(params):
    body = {"bucket": params["bucket"], "roleArn": params["roleArn"]}
    for name in ("prefix", "kmsKeyId", "clientToken"):
        value = _ecr_text(params, name)
        if value:
            body[name] = value
    name = _ecr_text(params, "name")
    if name:
        body["tags"] = [{"key": "Name", "value": name}]
    return body


def _s3files_mount_body(params, updating=False):
    body = {}
    for name in ("fileSystemId", "subnetId", "ipv4Address", "ipv6Address"):
        value = _ecr_text(params, name)
        if value:
            body[name] = value
    groups = _ecr_text(params, "securityGroups")
    if groups:
        body["securityGroups"] = [part.strip() for part in groups.split(",") if part.strip()]
    return body


def _s3files_access_point_body(params):
    body = {"fileSystemId": params["fileSystemId"]}
    name = _ecr_text(params, "name")
    if name:
        body["tags"] = [{"key": "Name", "value": name}]
    return body


def _s3files_policy_body(params):
    return {"policy": params["policy"]}


def _s3files_sync_body(params):
    return {
        "expirationDataRules": json.loads(params.get("expirationDataRulesJson") or "[]"),
        "importDataRules": json.loads(params.get("importDataRulesJson") or "[]"),
    }


def _s3files_tag_body(params):
    entries = []
    for pair in str(params.get("tags") or "").split(","):
        key, _, value = pair.partition("=")
        if key.strip():
            entries.append({"key": key.strip(), "value": value.strip()})
    return {"tags": entries}


# --- API Gateway console: v1 REST and v2 HTTP/WebSocket share one credential scope. ---


def _apigw_text(params, name):
    return str(params.get(name) or "").strip()


def _apigw_bool(params, name, default=None):
    if name not in params:
        return default
    value = params.get(name)
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if not text:
        return default
    return text in ("true", "1", "yes", "on")


CF_XMLNS = "http://cloudfront.amazonaws.com/doc/2020-05-31/"
register_namespace("", CF_XMLNS)


def _cf_escape(value):
    return html.escape(str(value if value is not None else ""), quote=False)


def _cf_quote(value):
    return quote(str(value or "").strip(), safe="")


def _cf_flag(value, default=False):
    if value is None:
        return default
    text = str(value).strip().lower()
    if not text:
        return default
    return text in ("true", "1", "yes", "on")


def _apigw_int(params, name):
    text = _apigw_text(params, name)
    return int(text) if text else None


def _apigw_json(params, name, default=None):
    text = _apigw_text(params, name)
    if not text:
        return default
    return json.loads(text)


def _apigw_tags(params):
    raw = params.get("tags")
    if isinstance(raw, dict):
        return {str(key): str(value) for key, value in raw.items()}
    tags = {}
    for pair in str(raw or "").split(","):
        key, _, value = pair.partition("=")
        if key.strip():
            tags[key.strip()] = value.strip()
    return tags


def _apigw_ops(params):
    ops = _apigw_json(params, "patchOperations", None)
    if ops is not None:
        if not isinstance(ops, list):
            raise ValueError("patchOperations must be a JSON array")
        return ops
    ops = []
    for key in (
        "name", "description", "version", "pathPart", "authorizationType",
        "operationName", "type", "uri", "httpMethod", "connectionType",
    ):
        value = _apigw_text(params, key)
        if value:
            ops.append({"op": "replace", "path": f"/{key}", "value": value})
    return ops


def _apigw_body(params, names, *, bools=(), ints=(), jsons=(), lists=()):
    body = {}
    for name in names:
        if name in params:
            value = _apigw_text(params, name)
            if value:
                body[name] = value
    for name in bools:
        if name in params:
            value = _apigw_bool(params, name)
            if value is not None:
                body[name] = value
    for name in ints:
        value = _apigw_int(params, name)
        if value is not None:
            body[name] = value
    for name in jsons:
        value = _apigw_json(params, name, None)
        if value is not None:
            body[name] = value
    for name in lists:
        if name in params:
            body[name] = _ec_csv(params.get(name))
    return body


def _apigw_v2_api_body(params, updating=False):
    body = {}
    names = (
        "name", "description", "version", "routeSelectionExpression",
        "apiKeySelectionExpression", "ipAddressType",
    )
    if not updating:
        names = names + ("protocolType",)
    for name in names:
        if name in params:
            value = _apigw_text(params, name)
            if value or updating:
                body[name] = value
    if "disableExecuteApiEndpoint" in params:
        value = _apigw_bool(params, "disableExecuteApiEndpoint")
        if value is not None:
            body["disableExecuteApiEndpoint"] = value
    if "tags" in params:
        tags = _apigw_tags(params)
        if tags:
            body["tags"] = tags
    cors = _apigw_json(params, "corsConfiguration", None)
    if cors is not None:
        if not isinstance(cors, dict):
            raise ValueError("corsConfiguration must be a JSON object")
        body["corsConfiguration"] = cors
    if not updating:
        body.setdefault("name", "unnamed")
        body.setdefault("protocolType", "HTTP")
    return body


def _apigw_v2_route_body(params):
    body = _apigw_body(
        params,
        ("routeKey", "target", "authorizationType", "authorizerId", "operationName"),
        bools=("apiKeyRequired",),
        jsons=("requestModels", "requestParameters"),
    )
    if "authorizerId" in params:
        body["authorizerId"] = _apigw_text(params, "authorizerId")
    if "authorizationScopes" in params:
        body["authorizationScopes"] = _ec_csv(params.get("authorizationScopes"))
    return body


def _apigw_v2_integration_body(params):
    return _apigw_body(
        params,
        (
            "integrationType", "integrationUri", "integrationMethod",
            "payloadFormatVersion", "connectionType", "description",
            "credentialsArn", "integrationSubtype", "passthroughBehavior",
            "templateSelectionExpression", "contentHandlingStrategy",
        ),
        ints=("timeoutInMillis",),
        jsons=("requestParameters", "requestTemplates", "responseParameters", "tlsConfig"),
    )


def _apigw_v2_stage_body(params):
    body = _apigw_body(
        params,
        ("stageName", "description", "deploymentId", "clientCertificateId"),
        bools=("autoDeploy",),
        jsons=("stageVariables", "defaultRouteSettings", "routeSettings", "accessLogSettings"),
    )
    if "tags" in params:
        body["tags"] = _apigw_tags(params)
    return body


def _apigw_v1_api_body(params):
    body = _apigw_body(params, ("name", "description", "version"))
    if "tags" in params:
        body["tags"] = _apigw_tags(params)
    if "binaryMediaTypes" in params:
        body["binaryMediaTypes"] = _ec_csv(params.get("binaryMediaTypes"))
    for name in ("endpointConfiguration", "policy"):
        value = _apigw_json(params, name, None)
        if value is not None:
            body[name] = value
    if "apiKeySource" in params:
        body["apiKeySource"] = _apigw_text(params, "apiKeySource")
    return body


def _apigw_v1_method_body(params):
    return _apigw_body(
        params,
        ("authorizationType", "authorizerId", "operationName", "requestValidatorId"),
        bools=("apiKeyRequired",),
        jsons=("requestModels", "requestParameters"),
        lists=("authorizationScopes",),
    )


def _apigw_v1_integration_body(params):
    return _apigw_body(
        params,
        (
            "type", "httpMethod", "uri", "connectionType", "credentials",
            "passthroughBehavior", "contentHandling", "connectionId",
        ),
        ints=("timeoutInMillis",),
        jsons=("requestParameters", "requestTemplates", "tlsConfig"),
        lists=("cacheKeyParameters",),
    )


def _apigw_v1_method_response_body(params):
    return _apigw_body(params, (), jsons=("responseParameters", "responseModels"))


def _apigw_v1_integration_response_body(params):
    return _apigw_body(
        params,
        ("selectionPattern", "contentHandling"),
        jsons=("responseParameters", "responseTemplates"),
    )


def _apigw_v1_stage_body(params):
    return _apigw_body(
        params,
        ("stageName", "deploymentId", "description"),
        bools=("tracingEnabled", "cacheClusterEnabled"),
        jsons=("variables", "accessLogSettings", "canarySettings"),
    )


def _apigw_v1_deployment_body(params):
    return _apigw_body(
        params,
        ("description", "stageName", "stageDescription"),
        jsons=("variables",),
    )


def _apigw_patch_body(params):
    return {"patchOperations": _apigw_ops(params)}


def _apigw_tag_body(params):
    return {"tags": _apigw_tags(params)}


def _apigw(method, path, build=None, query=(), list_query=(), ok=(200, 201, 202, 204)):
    def run(params, account, region, call, rest):
        values = {
            name: str(params.get(name) or "")
            for name in re.findall(r"\{(\w+)\}", path)
        }
        target = path.format(**values)
        pieces = []
        for name in query:
            value = _apigw_text(params, name)
            if value:
                pieces.append(f"{quote(name)}={quote(value)}")
        for name in list_query:
            for item in _ec_csv(params.get(name)):
                pieces.append(f"{quote(name)}={quote(item)}")
        if pieces:
            target += ("&" if "?" in target else "?") + "&".join(pieces)
        payload = build(params) if build else {}
        body = json.dumps(payload) if payload else ""
        status, text = rest("apigateway", account, region, method, target, body)
        return status in ok, status, text

    return run


ROUTE53_BASE = "/2013-04-01"
ROUTE53_XML = {"Content-Type": "application/xml"}


def _r53_text(params, name):
    value = params.get(name)
    return "" if value is None else str(value).strip()


def _r53_bool(value):
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in ("true", "yes", "1", "on")


def _r53_escape(value):
    return html.escape(str(value), quote=True)


def _r53_zone_id(params):
    value = _r53_text(params, "HostedZoneId") or _r53_text(params, "Id")
    if not value:
        raise ValueError("HostedZoneId is required")
    return value.rsplit("/", 1)[-1]


def _r53_query(params, mapping):
    query = {}
    for param, key in mapping:
        value = _r53_text(params, param)
        if value:
            query[key] = value
    return ("?" + urlencode(query)) if query else ""


def _r53_call(method, build, ok=(200, 201)):
    """A Route 53 REST/XML call whose path and body come from the form."""

    def run(params, account, region, call, rest):
        path, body = build(params, region)
        status, text = rest(
            "route53", account, region, method, ROUTE53_BASE + path, body, ROUTE53_XML
        )
        return status in ok, status, text

    return run


def _apigw_op(operation_id, label, cli, method, path, params=(), build=None, query=(), list_query=(), destructive=False):
    entry = {
        "id": operation_id,
        "label": label,
        "cli": cli,
        "params": list(params),
        "run": _apigw(method, path, build=build, query=query, list_query=list_query),
    }
    if destructive:
        entry["destructive"] = True
    return entry


def _apigateway_catalogue():
    api = field("apiId", "API ID", True)
    route = field("routeId", "Route ID", True)
    integration = field("integrationId", "Integration ID", True)
    stage = field("stageName", "Stage name", True)
    deployment = field("deploymentId", "Deployment ID", True)
    authorizer = field("authorizerId", "Authorizer ID", True)
    resource_arn = field("resourceArn", "Resource ARN", True)
    rest_api = field("restApiId", "REST API ID", True)
    resource = field("resourceId", "Resource ID", True)
    method = field("method", "HTTP method", True, placeholder="GET")
    status_code = field("statusCode", "Response status code", True, placeholder="200")
    patch_operations = field(
        "patchOperations", "Patch operations (JSON)", False, kind="textarea",
        placeholder='[{"op": "replace", "path": "/description", "value": "new"}]',
    )
    tags_field = field("tags", "Tags", False, placeholder="owner=platform, env=prod")
    pagination_v2 = [field("maxResults", "Max results", False, kind="number"), field("nextToken", "Next token")]
    pagination_v1 = [field("limit", "Limit", False, kind="number"), field("position", "Position")]

    operations = [
        # --- v2 (HTTP and WebSocket APIs) ---
        _apigw_op(
            "v2-get-apis", "List HTTP and WebSocket APIs", "aws apigatewayv2 get-apis",
            "GET", "/v2/apis", params=pagination_v2, query=("maxResults", "nextToken"),
        ),
        _apigw_op(
            "v2-get-api", "Describe an HTTP or WebSocket API", "aws apigatewayv2 get-api --api-id <id>",
            "GET", "/v2/apis/{apiId}", params=[api],
        ),
        _apigw_op(
            "v2-create-api", "Create an HTTP or WebSocket API", "aws apigatewayv2 create-api --name <name> --protocol-type HTTP",
            "POST", "/v2/apis",
            params=[
                field("name", "Name", True), field("protocolType", "Protocol type", False, default="HTTP", placeholder="HTTP or WEBSOCKET"),
                field("description", "Description"), field("tags", "Tags", False, placeholder="owner=platform"),
                field("corsConfiguration", "CORS configuration (JSON)", False, kind="textarea"),
            ],
            build=_apigw_v2_api_body,
        ),
        _apigw_op(
            "v2-update-api", "Update an HTTP or WebSocket API", "aws apigatewayv2 update-api --api-id <id>",
            "PATCH", "/v2/apis/{apiId}",
            params=[
                api, field("name", "Name"), field("description", "Description"), field("version", "Version"),
                field("corsConfiguration", "CORS configuration (JSON)", False, kind="textarea"),
                field("disableExecuteApiEndpoint", "Disable execute-api endpoint", False, kind="checkbox"),
            ],
            build=lambda p: _apigw_v2_api_body(p, updating=True),
        ),
        _apigw_op(
            "v2-delete-api", "Delete an HTTP or WebSocket API", "aws apigatewayv2 delete-api --api-id <id>",
            "DELETE", "/v2/apis/{apiId}", params=[api], destructive=True,
        ),
        _apigw_op(
            "v2-delete-cors", "Clear CORS configuration", "aws apigatewayv2 delete-cors-configuration --api-id <id>",
            "DELETE", "/v2/apis/{apiId}/cors", params=[api], destructive=True,
        ),
        _apigw_op(
            "v2-get-routes", "List routes", "aws apigatewayv2 get-routes --api-id <id>",
            "GET", "/v2/apis/{apiId}/routes", params=[api, *pagination_v2], query=("maxResults", "nextToken"),
        ),
        _apigw_op(
            "v2-get-route", "Describe a route", "aws apigatewayv2 get-route --api-id <id> --route-id <route>",
            "GET", "/v2/apis/{apiId}/routes/{routeId}", params=[api, route],
        ),
        _apigw_op(
            "v2-create-route", "Create a route", "aws apigatewayv2 create-route --api-id <id> --route-key 'GET /path'",
            "POST", "/v2/apis/{apiId}/routes",
            params=[
                api, field("routeKey", "Route key", True, placeholder="GET /health"),
                field("target", "Target", placeholder="integrations/<integration-id>"),
                field("authorizationType", "Authorization type", placeholder="NONE, JWT or CUSTOM"),
                field("authorizerId", "Authorizer ID"), field("authorizationScopes", "Authorization scopes", placeholder="scope-a, scope-b"),
                field("apiKeyRequired", "API key required", False, kind="checkbox"), field("operationName", "Operation name"),
            ],
            build=_apigw_v2_route_body,
        ),
        _apigw_op(
            "v2-update-route", "Update a route", "aws apigatewayv2 update-route --api-id <id> --route-id <route>",
            "PATCH", "/v2/apis/{apiId}/routes/{routeId}",
            params=[
                api, route, field("routeKey", "Route key"), field("target", "Target"),
                field("authorizationType", "Authorization type"), field("authorizerId", "Authorizer ID"),
                field("authorizationScopes", "Authorization scopes"), field("apiKeyRequired", "API key required", False, kind="checkbox"),
                field("operationName", "Operation name"),
            ],
            build=_apigw_v2_route_body,
        ),
        _apigw_op(
            "v2-delete-route", "Delete a route", "aws apigatewayv2 delete-route --api-id <id> --route-id <route>",
            "DELETE", "/v2/apis/{apiId}/routes/{routeId}", params=[api, route], destructive=True,
        ),
        _apigw_op(
            "v2-get-integrations", "List integrations", "aws apigatewayv2 get-integrations --api-id <id>",
            "GET", "/v2/apis/{apiId}/integrations", params=[api, *pagination_v2], query=("maxResults", "nextToken"),
        ),
        _apigw_op(
            "v2-get-integration", "Describe an integration", "aws apigatewayv2 get-integration --api-id <id> --integration-id <id>",
            "GET", "/v2/apis/{apiId}/integrations/{integrationId}", params=[api, integration],
        ),
        _apigw_op(
            "v2-create-integration", "Create an integration", "aws apigatewayv2 create-integration --api-id <id> --integration-type AWS_PROXY",
            "POST", "/v2/apis/{apiId}/integrations",
            params=[
                api, field("integrationType", "Integration type", True, default="AWS_PROXY", placeholder="AWS_PROXY, HTTP_PROXY or MOCK"),
                field("integrationUri", "Integration URI", placeholder="arn:aws:lambda:…:function:<name>"),
                field("integrationMethod", "Integration method", placeholder="POST"),
                field("payloadFormatVersion", "Payload format version", placeholder="2.0"),
                field("timeoutInMillis", "Timeout (ms)", False, kind="number"),
                field("connectionType", "Connection type", placeholder="INTERNET"),
                field("description", "Description"), field("credentialsArn", "Credentials ARN"),
            ],
            build=_apigw_v2_integration_body,
        ),
        _apigw_op(
            "v2-update-integration", "Update an integration", "aws apigatewayv2 update-integration --api-id <id> --integration-id <id>",
            "PATCH", "/v2/apis/{apiId}/integrations/{integrationId}",
            params=[
                api, integration, field("integrationType", "Integration type"), field("integrationUri", "Integration URI"),
                field("integrationMethod", "Integration method"), field("payloadFormatVersion", "Payload format version"),
                field("timeoutInMillis", "Timeout (ms)", False, kind="number"), field("connectionType", "Connection type"),
                field("description", "Description"), field("credentialsArn", "Credentials ARN"),
            ],
            build=_apigw_v2_integration_body,
        ),
        _apigw_op(
            "v2-delete-integration", "Delete an integration", "aws apigatewayv2 delete-integration --api-id <id> --integration-id <id>",
            "DELETE", "/v2/apis/{apiId}/integrations/{integrationId}", params=[api, integration], destructive=True,
        ),
        _apigw_op(
            "v2-get-stages", "List stages", "aws apigatewayv2 get-stages --api-id <id>",
            "GET", "/v2/apis/{apiId}/stages", params=[api, *pagination_v2], query=("maxResults", "nextToken"),
        ),
        _apigw_op(
            "v2-get-stage", "Describe a stage", "aws apigatewayv2 get-stage --api-id <id> --stage-name <stage>",
            "GET", "/v2/apis/{apiId}/stages/{stageName}", params=[api, stage],
        ),
        _apigw_op(
            "v2-create-stage", "Create a stage", "aws apigatewayv2 create-stage --api-id <id> --stage-name <stage>",
            "POST", "/v2/apis/{apiId}/stages",
            params=[
                api, stage, field("autoDeploy", "Auto deploy", False, kind="checkbox"),
                field("description", "Description"), field("stageVariables", "Stage variables (JSON)", False, kind="textarea"),
                tags_field,
            ],
            build=_apigw_v2_stage_body,
        ),
        _apigw_op(
            "v2-update-stage", "Update a stage", "aws apigatewayv2 update-stage --api-id <id> --stage-name <stage>",
            "PATCH", "/v2/apis/{apiId}/stages/{stageName}",
            params=[
                api, stage, field("autoDeploy", "Auto deploy", False, kind="checkbox"),
                field("description", "Description"), field("stageVariables", "Stage variables (JSON)", False, kind="textarea"),
                field("deploymentId", "Deployment ID"), field("clientCertificateId", "Client certificate ID"),
            ],
            build=_apigw_v2_stage_body,
        ),
        _apigw_op(
            "v2-delete-stage", "Delete a stage", "aws apigatewayv2 delete-stage --api-id <id> --stage-name <stage>",
            "DELETE", "/v2/apis/{apiId}/stages/{stageName}", params=[api, stage], destructive=True,
        ),
        _apigw_op(
            "v2-get-deployments", "List deployments", "aws apigatewayv2 get-deployments --api-id <id>",
            "GET", "/v2/apis/{apiId}/deployments", params=[api, *pagination_v2], query=("maxResults", "nextToken"),
        ),
        _apigw_op(
            "v2-get-deployment", "Describe a deployment", "aws apigatewayv2 get-deployment --api-id <id> --deployment-id <id>",
            "GET", "/v2/apis/{apiId}/deployments/{deploymentId}", params=[api, deployment],
        ),
        _apigw_op(
            "v2-create-deployment", "Create a deployment", "aws apigatewayv2 create-deployment --api-id <id>",
            "POST", "/v2/apis/{apiId}/deployments",
            params=[api, field("description", "Description")],
            build=lambda p: _apigw_body(p, ("description",)),
        ),
        _apigw_op(
            "v2-delete-deployment", "Delete a deployment", "aws apigatewayv2 delete-deployment --api-id <id> --deployment-id <id>",
            "DELETE", "/v2/apis/{apiId}/deployments/{deploymentId}", params=[api, deployment], destructive=True,
        ),
        _apigw_op(
            "v2-get-authorizers", "List authorizers", "aws apigatewayv2 get-authorizers --api-id <id>",
            "GET", "/v2/apis/{apiId}/authorizers", params=[api, *pagination_v2], query=("maxResults", "nextToken"),
        ),
        _apigw_op(
            "v2-get-authorizer", "Describe an authorizer", "aws apigatewayv2 get-authorizer --api-id <id> --authorizer-id <id>",
            "GET", "/v2/apis/{apiId}/authorizers/{authorizerId}", params=[api, authorizer],
        ),
        _apigw_op(
            "v2-get-tags", "List tags", "aws apigatewayv2 get-tags --resource-arn <arn>",
            "GET", "/v2/tags/{resourceArn}", params=[resource_arn],
        ),
        _apigw_op(
            "v2-tag-resource", "Add tags", "aws apigatewayv2 tag-resource --resource-arn <arn> --tags k=v",
            "POST", "/v2/tags/{resourceArn}", params=[resource_arn, tags_field], build=_apigw_tag_body,
        ),
        _apigw_op(
            "v2-untag-resource", "Remove tags", "aws apigatewayv2 untag-resource --resource-arn <arn> --tag-keys <key>",
            "DELETE", "/v2/tags/{resourceArn}",
            params=[resource_arn, field("tagKeys", "Tag keys", True, placeholder="owner, env")],
            list_query=("tagKeys",), destructive=True,
        ),
        # --- v1 (REST APIs) ---
        _apigw_op(
            "v1-get-rest-apis", "List REST APIs", "aws apigateway get-rest-apis",
            "GET", "/restapis", params=pagination_v1, query=("limit", "position"),
        ),
        _apigw_op(
            "v1-get-rest-api", "Describe a REST API", "aws apigateway get-rest-api --rest-api-id <id>",
            "GET", "/restapis/{restApiId}", params=[rest_api],
        ),
        _apigw_op(
            "v1-create-rest-api", "Create a REST API", "aws apigateway create-rest-api --name <name>",
            "POST", "/restapis",
            params=[field("name", "Name", True), field("description", "Description"), field("version", "Version"), tags_field],
            build=_apigw_v1_api_body,
        ),
        _apigw_op(
            "v1-update-rest-api", "Update a REST API", "aws apigateway update-rest-api --rest-api-id <id>",
            "PATCH", "/restapis/{restApiId}",
            params=[rest_api, patch_operations, field("name", "Name"), field("description", "Description")],
            build=_apigw_patch_body,
        ),
        _apigw_op(
            "v1-delete-rest-api", "Delete a REST API", "aws apigateway delete-rest-api --rest-api-id <id>",
            "DELETE", "/restapis/{restApiId}", params=[rest_api], destructive=True,
        ),
        _apigw_op(
            "v1-get-resources", "List resources", "aws apigateway get-resources --rest-api-id <id>",
            "GET", "/restapis/{restApiId}/resources", params=[rest_api, *pagination_v1], query=("limit", "position"),
        ),
        _apigw_op(
            "v1-get-resource", "Describe a resource", "aws apigateway get-resource --rest-api-id <id> --resource-id <id>",
            "GET", "/restapis/{restApiId}/resources/{resourceId}", params=[rest_api, resource],
        ),
        _apigw_op(
            "v1-create-resource", "Create a resource", "aws apigateway create-resource --rest-api-id <id> --parent-id <id> --path-part <part>",
            "POST", "/restapis/{restApiId}/resources/{parentId}",
            params=[rest_api, field("parentId", "Parent resource ID", True), field("pathPart", "Path part", True)],
            build=lambda p: {"pathPart": p["pathPart"]},
        ),
        _apigw_op(
            "v1-update-resource", "Update a resource", "aws apigateway update-resource --rest-api-id <id> --resource-id <id>",
            "PATCH", "/restapis/{restApiId}/resources/{resourceId}",
            params=[rest_api, resource, patch_operations, field("pathPart", "Path part")], build=_apigw_patch_body,
        ),
        _apigw_op(
            "v1-delete-resource", "Delete a resource", "aws apigateway delete-resource --rest-api-id <id> --resource-id <id>",
            "DELETE", "/restapis/{restApiId}/resources/{resourceId}", params=[rest_api, resource], destructive=True,
        ),
        _apigw_op(
            "v1-put-method", "Add a method", "aws apigateway put-method --rest-api-id <id> --resource-id <id> --http-method GET",
            "PUT", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}",
            params=[
                rest_api, resource, method, field("authorizationType", "Authorization type", placeholder="NONE, CUSTOM or AWS_IAM"),
                field("authorizerId", "Authorizer ID"), field("apiKeyRequired", "API key required", False, kind="checkbox"),
                field("operationName", "Operation name"),
            ],
            build=_apigw_v1_method_body,
        ),
        _apigw_op(
            "v1-get-method", "Describe a method", "aws apigateway get-method --rest-api-id <id> --resource-id <id> --http-method GET",
            "GET", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}", params=[rest_api, resource, method],
        ),
        _apigw_op(
            "v1-update-method", "Update a method", "aws apigateway update-method --rest-api-id <id> --resource-id <id> --http-method GET",
            "PATCH", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}",
            params=[rest_api, resource, method, patch_operations, field("authorizationType", "Authorization type")],
            build=_apigw_patch_body,
        ),
        _apigw_op(
            "v1-delete-method", "Delete a method", "aws apigateway delete-method --rest-api-id <id> --resource-id <id> --http-method GET",
            "DELETE", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}",
            params=[rest_api, resource, method], destructive=True,
        ),
        _apigw_op(
            "v1-put-method-response", "Add a method response", "aws apigateway put-method-response --rest-api-id <id> --resource-id <id> --http-method GET --status-code 200",
            "PUT", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/responses/{statusCode}",
            params=[
                rest_api, resource, method, status_code,
                field("responseParameters", "Response parameters (JSON)", False, kind="textarea"),
                field("responseModels", "Response models (JSON)", False, kind="textarea"),
            ],
            build=_apigw_v1_method_response_body,
        ),
        _apigw_op(
            "v1-get-method-response", "Describe a method response", "aws apigateway get-method-response --rest-api-id <id> --resource-id <id> --http-method GET --status-code 200",
            "GET", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/responses/{statusCode}",
            params=[rest_api, resource, method, status_code],
        ),
        _apigw_op(
            "v1-delete-method-response", "Delete a method response", "aws apigateway delete-method-response --rest-api-id <id> --resource-id <id> --http-method GET --status-code 200",
            "DELETE", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/responses/{statusCode}",
            params=[rest_api, resource, method, status_code], destructive=True,
        ),
        _apigw_op(
            "v1-put-integration", "Set a method integration", "aws apigateway put-integration --rest-api-id <id> --resource-id <id> --http-method GET --type AWS_PROXY",
            "PUT", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration",
            params=[
                rest_api, resource, method,
                field("type", "Integration type", True, default="AWS_PROXY", placeholder="AWS_PROXY, HTTP_PROXY, AWS or MOCK"),
                field("httpMethod", "Integration HTTP method", placeholder="POST"),
                field("uri", "Integration URI", placeholder="arn:aws:lambda:…:function:<name>"),
                field("connectionType", "Connection type", placeholder="INTERNET"), field("credentials", "Credentials ARN"),
                field("passthroughBehavior", "Passthrough behavior", placeholder="WHEN_NO_MATCH"),
                field("timeoutInMillis", "Timeout (ms)", False, kind="number"), field("contentHandling", "Content handling"),
                field("requestTemplates", "Request templates (JSON)", False, kind="textarea"),
            ],
            build=_apigw_v1_integration_body,
        ),
        _apigw_op(
            "v1-get-integration", "Describe a method integration", "aws apigateway get-integration --rest-api-id <id> --resource-id <id> --http-method GET",
            "GET", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration",
            params=[rest_api, resource, method],
        ),
        _apigw_op(
            "v1-update-integration", "Update a method integration", "aws apigateway update-integration --rest-api-id <id> --resource-id <id> --http-method GET",
            "PATCH", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration",
            params=[
                rest_api, resource, method, patch_operations, field("type", "Integration type"),
                field("uri", "Integration URI"), field("httpMethod", "Integration HTTP method"),
                field("connectionType", "Connection type"),
            ],
            build=_apigw_patch_body,
        ),
        _apigw_op(
            "v1-delete-integration", "Delete a method integration", "aws apigateway delete-integration --rest-api-id <id> --resource-id <id> --http-method GET",
            "DELETE", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration",
            params=[rest_api, resource, method], destructive=True,
        ),
        _apigw_op(
            "v1-put-integration-response", "Add an integration response", "aws apigateway put-integration-response --rest-api-id <id> --resource-id <id> --http-method GET --status-code 200",
            "PUT", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration/responses/{statusCode}",
            params=[
                rest_api, resource, method, status_code, field("selectionPattern", "Selection pattern"),
                field("responseParameters", "Response parameters (JSON)", False, kind="textarea"),
                field("responseTemplates", "Response templates (JSON)", False, kind="textarea"),
                field("contentHandling", "Content handling"),
            ],
            build=_apigw_v1_integration_response_body,
        ),
        _apigw_op(
            "v1-get-integration-response", "Describe an integration response", "aws apigateway get-integration-response --rest-api-id <id> --resource-id <id> --http-method GET --status-code 200",
            "GET", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration/responses/{statusCode}",
            params=[rest_api, resource, method, status_code],
        ),
        _apigw_op(
            "v1-delete-integration-response", "Delete an integration response", "aws apigateway delete-integration-response --rest-api-id <id> --resource-id <id> --http-method GET --status-code 200",
            "DELETE", "/restapis/{restApiId}/resources/{resourceId}/methods/{method}/integration/responses/{statusCode}",
            params=[rest_api, resource, method, status_code], destructive=True,
        ),
        _apigw_op(
            "v1-create-deployment", "Create a deployment", "aws apigateway create-deployment --rest-api-id <id>",
            "POST", "/restapis/{restApiId}/deployments",
            params=[
                rest_api, field("description", "Description"), field("stageName", "Stage name"),
                field("stageDescription", "Stage description"), field("variables", "Stage variables (JSON)", False, kind="textarea"),
            ],
            build=_apigw_v1_deployment_body,
        ),
        _apigw_op(
            "v1-get-deployments", "List deployments", "aws apigateway get-deployments --rest-api-id <id>",
            "GET", "/restapis/{restApiId}/deployments", params=[rest_api, *pagination_v1], query=("limit", "position"),
        ),
        _apigw_op(
            "v1-get-deployment", "Describe a deployment", "aws apigateway get-deployment --rest-api-id <id> --deployment-id <id>",
            "GET", "/restapis/{restApiId}/deployments/{deploymentId}", params=[rest_api, deployment],
        ),
        _apigw_op(
            "v1-update-deployment", "Update a deployment", "aws apigateway update-deployment --rest-api-id <id> --deployment-id <id>",
            "PATCH", "/restapis/{restApiId}/deployments/{deploymentId}",
            params=[rest_api, deployment, patch_operations, field("description", "Description")], build=_apigw_patch_body,
        ),
        _apigw_op(
            "v1-delete-deployment", "Delete a deployment", "aws apigateway delete-deployment --rest-api-id <id> --deployment-id <id>",
            "DELETE", "/restapis/{restApiId}/deployments/{deploymentId}", params=[rest_api, deployment], destructive=True,
        ),
        _apigw_op(
            "v1-create-stage", "Create a stage", "aws apigateway create-stage --rest-api-id <id> --stage-name <stage>",
            "POST", "/restapis/{restApiId}/stages",
            params=[
                rest_api, stage, field("deploymentId", "Deployment ID"), field("description", "Description"),
                field("variables", "Stage variables (JSON)", False, kind="textarea"),
            ],
            build=_apigw_v1_stage_body,
        ),
        _apigw_op(
            "v1-get-stages", "List stages", "aws apigateway get-stages --rest-api-id <id>",
            "GET", "/restapis/{restApiId}/stages", params=[rest_api],
        ),
        _apigw_op(
            "v1-get-stage", "Describe a stage", "aws apigateway get-stage --rest-api-id <id> --stage-name <stage>",
            "GET", "/restapis/{restApiId}/stages/{stageName}", params=[rest_api, stage],
        ),
        _apigw_op(
            "v1-update-stage", "Update a stage", "aws apigateway update-stage --rest-api-id <id> --stage-name <stage>",
            "PATCH", "/restapis/{restApiId}/stages/{stageName}",
            params=[rest_api, stage, patch_operations, field("description", "Description")], build=_apigw_patch_body,
        ),
        _apigw_op(
            "v1-delete-stage", "Delete a stage", "aws apigateway delete-stage --rest-api-id <id> --stage-name <stage>",
            "DELETE", "/restapis/{restApiId}/stages/{stageName}", params=[rest_api, stage], destructive=True,
        ),
        _apigw_op(
            "v1-get-authorizers", "List authorizers", "aws apigateway get-authorizers --rest-api-id <id>",
            "GET", "/restapis/{restApiId}/authorizers", params=[rest_api, *pagination_v1], query=("limit", "position"),
        ),
        _apigw_op(
            "v1-get-authorizer", "Describe an authorizer", "aws apigateway get-authorizer --rest-api-id <id> --authorizer-id <id>",
            "GET", "/restapis/{restApiId}/authorizers/{authorizerId}", params=[rest_api, authorizer],
        ),
        _apigw_op(
            "v1-get-tags", "List tags", "aws apigateway get-tags --resource-arn <arn>",
            "GET", "/tags/{resourceArn}", params=[resource_arn],
        ),
        _apigw_op(
            "v1-tag-resource", "Add tags", "aws apigateway tag-resource --resource-arn <arn> --tags k=v",
            "PUT", "/tags/{resourceArn}", params=[resource_arn, tags_field], build=_apigw_tag_body,
        ),
        _apigw_op(
            "v1-untag-resource", "Remove tags", "aws apigateway untag-resource --resource-arn <arn> --tag-keys <key>",
            "DELETE", "/tags/{resourceArn}",
            params=[resource_arn, field("tagKeys", "Tag keys", True, placeholder="owner, env")],
            list_query=("tagKeys",), destructive=True,
        ),
    ]
    return {
        "description": "REST APIs (v1) and HTTP and WebSocket APIs (v2): routes, integrations, stages, deployments, authorizers, CORS and tags.",
        "operations": operations,
    }


def _r53_create_zone(params, region):
    name = _r53_text(params, "Name")
    if not name:
        raise ValueError("Name is required")
    caller = _r53_text(params, "CallerReference") or f"emuplane-{uuid.uuid4()}"
    comment = str(params.get("Comment") or "")
    vpc_id = _r53_text(params, "VpcId")
    private = _r53_bool(params.get("PrivateZone")) or bool(vpc_id)
    if _r53_bool(params.get("PrivateZone")) and not vpc_id:
        raise ValueError("VpcId is required for a private hosted zone")
    config = "<HostedZoneConfig>"
    if comment:
        config += f"<Comment>{_r53_escape(comment)}</Comment>"
    if private:
        config += "<PrivateZone>true</PrivateZone>"
    config += "</HostedZoneConfig>"
    vpc = ""
    if vpc_id:
        vpc_region = _r53_text(params, "VpcRegion") or region
        vpc = (
            f"<VPC><VPCRegion>{_r53_escape(vpc_region)}</VPCRegion>"
            f"<VPCId>{_r53_escape(vpc_id)}</VPCId></VPC>"
        )
    body = (
        "<CreateHostedZoneRequest>"
        f"<Name>{_r53_escape(name)}</Name>"
        f"<CallerReference>{_r53_escape(caller)}</CallerReference>"
        f"{config}{vpc}</CreateHostedZoneRequest>"
    )
    return "/hostedzone", body


def _r53_update_zone_comment(params, _region):
    zone_id = _r53_zone_id(params)
    body = (
        "<UpdateHostedZoneCommentRequest>"
        f"<Comment>{_r53_escape(str(params.get('Comment') or ''))}</Comment>"
        "</UpdateHostedZoneCommentRequest>"
    )
    return f"/hostedzone/{quote(zone_id, safe='')}", body


def _r53_zone_path(params, _region):
    return f"/hostedzone/{quote(_r53_zone_id(params), safe='')}", ""


def _r53_list_records(params, _region):
    zone_id = _r53_zone_id(params)
    query = _r53_query(
        params,
        (("Name", "name"), ("Type", "type"), ("Identifier", "identifier"), ("MaxItems", "maxitems")),
    )
    return f"/hostedzone/{quote(zone_id, safe='')}/rrset{query}", ""


def _r53_change_path(params, _region):
    zone_id = _r53_zone_id(params)
    return f"/hostedzone/{quote(zone_id, safe='')}/rrset", _r53_change_body(params)


def _r53_values(params):
    raw = params.get("Values")
    if isinstance(raw, list):
        items = [str(item).strip() for item in raw]
    else:
        items = [line.strip() for line in str(raw or "").splitlines()]
    values = [item for item in items if item]
    if not values:
        single = _r53_text(params, "Value")
        if single:
            values = [single]
    return values


def _r53_record_set(params):
    """One ResourceRecordSet from the form, or from `RecordSetJson` for the advanced fields."""
    record = {}
    raw = params.get("RecordSetJson")
    if raw:
        loaded = json.loads(raw) if isinstance(raw, str) else raw
        if not isinstance(loaded, dict):
            raise ValueError("RecordSetJson must be a JSON object")
        record.update(loaded)

    def put(field_name, value):
        if value not in (None, "") and record.get(field_name) in (None, ""):
            record[field_name] = value

    put("Name", _r53_text(params, "Name"))
    name = record.get("Name")
    if not name:
        raise ValueError("Name is required")
    name = str(name)
    if not name.endswith("."):
        name += "."
    record["Name"] = name
    put("Type", _r53_text(params, "Type") or "A")
    record["Type"] = str(record.get("Type") or "A").upper()

    ttl = record.get("TTL")
    if ttl in (None, ""):
        ttl = _r53_text(params, "TTL")
    if ttl not in (None, ""):
        record["TTL"] = str(ttl)

    alias = record.get("AliasTarget")
    alias_dns = _r53_text(params, "AliasDNSName")
    alias_zone = _r53_text(params, "AliasHostedZoneId")
    if not alias and (alias_dns or alias_zone):
        if not alias_dns or not alias_zone:
            raise ValueError("AliasDNSName and AliasHostedZoneId must both be set for an alias record")
        alias = {
            "HostedZoneId": alias_zone,
            "DNSName": alias_dns,
            "EvaluateTargetHealth": _r53_bool(params.get("EvaluateTargetHealth")),
        }
    if alias:
        if not isinstance(alias, dict):
            raise ValueError("AliasTarget must be an object")
        target = {
            "HostedZoneId": str(alias.get("HostedZoneId") or ""),
            "DNSName": str(alias.get("DNSName") or ""),
            "EvaluateTargetHealth": _r53_bool(alias.get("EvaluateTargetHealth")),
        }
        if target["DNSName"] and not target["DNSName"].endswith("."):
            target["DNSName"] += "."
        if not target["HostedZoneId"] or not target["DNSName"]:
            raise ValueError("AliasTarget needs HostedZoneId and DNSName")
        record["AliasTarget"] = target

    values = record.get("ResourceRecords")
    if values is None:
        values = _r53_values(params)
    if values:
        if not isinstance(values, list):
            values = [values]
        record["ResourceRecords"] = [
            str(entry.get("Value", "")) if isinstance(entry, dict) else str(entry)
            for entry in values
            if (entry.get("Value", "") if isinstance(entry, dict) else entry)
        ]

    if not record.get("AliasTarget") and not record.get("ResourceRecords"):
        raise ValueError("enter at least one record value or an alias target")
    if not record.get("AliasTarget") and not record.get("TTL"):
        record["TTL"] = "300"

    for param, field_name in (
        ("SetIdentifier", "SetIdentifier"),
        ("Region", "Region"),
        ("Failover", "Failover"),
        ("HealthCheckId", "HealthCheckId"),
    ):
        value = _r53_text(params, param)
        if value:
            put(field_name, value)
    weight = _r53_text(params, "Weight")
    if weight and record.get("Weight") in (None, ""):
        record["Weight"] = int(weight)
    if _r53_bool(params.get("MultiValueAnswer")):
        put("MultiValueAnswer", True)

    geo = record.get("GeoLocation")
    if not isinstance(geo, dict):
        geo = {}
    for param, field_name in (
        ("GeoContinentCode", "ContinentCode"),
        ("GeoCountryCode", "CountryCode"),
        ("GeoSubdivisionCode", "SubdivisionCode"),
    ):
        value = _r53_text(params, param)
        if value and not geo.get(field_name):
            geo[field_name] = value
    if geo:
        record["GeoLocation"] = geo

    collection = _r53_text(params, "CidrCollectionId")
    location = _r53_text(params, "CidrLocationName")
    if (collection or location) and not record.get("CidrRoutingConfig"):
        record["CidrRoutingConfig"] = {"CollectionId": collection, "LocationName": location}
    return record


def _r53_record_xml(record):
    parts = [
        f"<Name>{_r53_escape(record['Name'])}</Name>",
        f"<Type>{_r53_escape(record['Type'])}</Type>",
    ]
    if record.get("SetIdentifier"):
        parts.append(f"<SetIdentifier>{_r53_escape(record['SetIdentifier'])}</SetIdentifier>")
    if record.get("Weight") not in (None, ""):
        parts.append(f"<Weight>{_r53_escape(record['Weight'])}</Weight>")
    if record.get("Region"):
        parts.append(f"<Region>{_r53_escape(record['Region'])}</Region>")
    if record.get("Failover"):
        parts.append(f"<Failover>{_r53_escape(record['Failover'])}</Failover>")
    if "MultiValueAnswer" in record:
        parts.append(
            "<MultiValueAnswer>"
            f"{'true' if _r53_bool(record['MultiValueAnswer']) else 'false'}"
            "</MultiValueAnswer>"
        )
    if record.get("TTL") not in (None, ""):
        parts.append(f"<TTL>{_r53_escape(record['TTL'])}</TTL>")
    alias = record.get("AliasTarget")
    if isinstance(alias, dict):
        parts.append(
            "<AliasTarget>"
            f"<HostedZoneId>{_r53_escape(alias.get('HostedZoneId', ''))}</HostedZoneId>"
            f"<DNSName>{_r53_escape(alias.get('DNSName', ''))}</DNSName>"
            "<EvaluateTargetHealth>"
            f"{'true' if _r53_bool(alias.get('EvaluateTargetHealth')) else 'false'}"
            "</EvaluateTargetHealth></AliasTarget>"
        )
    values = record.get("ResourceRecords") or []
    if values:
        entries = "".join(
            f"<ResourceRecord><Value>{_r53_escape(value)}</Value></ResourceRecord>"
            for value in values
        )
        parts.append(f"<ResourceRecords>{entries}</ResourceRecords>")
    if record.get("HealthCheckId"):
        parts.append(f"<HealthCheckId>{_r53_escape(record['HealthCheckId'])}</HealthCheckId>")
    geo = record.get("GeoLocation")
    if isinstance(geo, dict) and geo:
        inner = "".join(
            f"<{name}>{_r53_escape(geo[field])}</{name}>"
            for field, name in (
                ("ContinentCode", "ContinentCode"),
                ("CountryCode", "CountryCode"),
                ("SubdivisionCode", "SubdivisionCode"),
            )
            if geo.get(field)
        )
        if inner:
            parts.append(f"<GeoLocation>{inner}</GeoLocation>")
    cidr = record.get("CidrRoutingConfig")
    if isinstance(cidr, dict) and (cidr.get("CollectionId") or cidr.get("LocationName")):
        parts.append(
            "<CidrRoutingConfig>"
            f"<CollectionId>{_r53_escape(cidr.get('CollectionId', ''))}</CollectionId>"
            f"<LocationName>{_r53_escape(cidr.get('LocationName', ''))}</LocationName>"
            "</CidrRoutingConfig>"
        )
    proximity = record.get("GeoProximityLocation")
    if isinstance(proximity, dict) and proximity:
        inner = ""
        for field in ("AWSRegion", "LocalZoneGroup"):
            if proximity.get(field):
                inner += f"<{field}>{_r53_escape(proximity[field])}</{field}>"
        coords = proximity.get("Coordinates")
        if isinstance(coords, dict):
            inner += (
                "<Coordinates>"
                f"<Latitude>{_r53_escape(coords.get('Latitude', ''))}</Latitude>"
                f"<Longitude>{_r53_escape(coords.get('Longitude', ''))}</Longitude>"
                "</Coordinates>"
            )
        if proximity.get("Bias") not in (None, ""):
            inner += f"<Bias>{_r53_escape(proximity['Bias'])}</Bias>"
        if inner:
            parts.append(f"<GeoProximityLocation>{inner}</GeoProximityLocation>")
    return "<ResourceRecordSet>" + "".join(parts) + "</ResourceRecordSet>"


def _r53_change_body(params):
    action = (_r53_text(params, "Action") or "UPSERT").upper()
    if action not in ("CREATE", "UPSERT", "DELETE"):
        raise ValueError("Action must be CREATE, UPSERT or DELETE")
    record = _r53_record_set(params)
    comment = str(params.get("Comment") or "")
    comment_xml = f"<Comment>{_r53_escape(comment)}</Comment>" if comment else ""
    return (
        "<ChangeResourceRecordSetsRequest><ChangeBatch>"
        f"{comment_xml}<Changes><Change>"
        f"<Action>{action}</Action>{_r53_record_xml(record)}"
        "</Change></Changes></ChangeBatch></ChangeResourceRecordSetsRequest>"
    )


def _r53_change_id(params, _region):
    change_id = _r53_text(params, "ChangeId") or _r53_text(params, "Id")
    if not change_id:
        raise ValueError("ChangeId is required")
    return f"/change/{quote(change_id.rsplit('/', 1)[-1], safe='')}", ""


def _r53_resource(params):
    resource_type = _r53_text(params, "ResourceType") or "hostedzone"
    resource_id = (
        _r53_text(params, "ResourceId")
        or _r53_text(params, "HostedZoneId")
        or _r53_text(params, "Id")
    )
    if not resource_id:
        raise ValueError("ResourceId is required")
    return resource_type, resource_id.rsplit("/", 1)[-1]


def _r53_tags_path(params, _region):
    resource_type, resource_id = _r53_resource(params)
    return f"/tags/{quote(resource_type, safe='')}/{quote(resource_id, safe='')}", ""


def _r53_change_tags_body(params):
    _resource_type, _resource_id = _r53_resource(params)
    tags = []
    raw = params.get("AddTags")
    if isinstance(raw, dict):
        tags = [(str(key), str(value)) for key, value in raw.items() if str(key).strip()]
    else:
        for pair in str(raw or "").split(","):
            key, _, value = pair.partition("=")
            if key.strip():
                tags.append((key.strip(), value.strip()))
    raw_json = params.get("AddTagsJson")
    if raw_json:
        loaded = json.loads(raw_json) if isinstance(raw_json, str) else raw_json
        if isinstance(loaded, dict):
            tags.extend((str(key), str(value)) for key, value in loaded.items() if str(key).strip())
    raw_remove = params.get("RemoveTagKeys")
    if isinstance(raw_remove, list):
        remove = [str(key).strip() for key in raw_remove if str(key).strip()]
    else:
        remove = [key.strip() for key in str(raw_remove or "").split(",") if key.strip()]
    if not tags and not remove:
        raise ValueError("AddTags or RemoveTagKeys is required")
    parts = ["<ChangeTagsForResourceRequest>"]
    if tags:
        parts.append(
            "<AddTags>"
            + "".join(
                f"<Tag><Key>{_r53_escape(key)}</Key><Value>{_r53_escape(value)}</Value></Tag>"
                for key, value in tags
            )
            + "</AddTags>"
        )
    if remove:
        parts.append(
            "<RemoveTagKeys>"
            + "".join(f"<Key>{_r53_escape(key)}</Key>" for key in remove)
            + "</RemoveTagKeys>"
        )
    parts.append("</ChangeTagsForResourceRequest>")
    return "".join(parts)


def _r53_change_tags(params, region):
    path, _ = _r53_tags_path(params, region)
    return path, _r53_change_tags_body(params)


def _cf_local(element):
    tag = element.tag
    return tag.split("}")[-1] if "}" in tag else tag


def _cf_path(template, params, placeholders):
    values = {name: _cf_quote(params.get(name)) for name in placeholders}
    return template.format(**values)


def _cf_query(pairs):
    parts = [
        f"{quote(str(name))}={quote(str(value).strip(), safe='')}"
        for name, value in pairs
        if str(value or "").strip()
    ]
    return "?" + "&".join(parts) if parts else ""


def _cf_etag(headers):
    for name, value in (headers or {}).items():
        if name.lower() == "etag":
            return str(value).strip('"')
    return ""


def _cf_raw_get(rest, account, region, path):
    """GET ... answering (status, text, etag), so a conditional write can name the ETag."""
    status, text, headers = rest(
        "cloudfront", account, region, "GET", path, "", {}, True
    )
    return status, text, _cf_etag(headers)


def _cf_send(
    method,
    template,
    placeholders=(),
    query=(),
    fixed_query=(),
    headers=None,
    build=None,
    ok=(200, 201, 204),
):
    def run(params, account, region, call, rest):
        target = _cf_path(template, params, placeholders)
        pairs = [(name, params.get(name)) for name in query]
        target += _cf_query(pairs + list(fixed_query))
        body = build(params) if build else ""
        if headers:
            status, text = rest("cloudfront", account, region, method, target, body, headers)
        else:
            status, text = rest("cloudfront", account, region, method, target, body)
        return status in ok, status, text

    return run


def _cf_conditional_delete(template, placeholders=()):
    def run(params, account, region, call, rest):
        target = _cf_path(template, params, placeholders)
        status, text, etag = _cf_raw_get(rest, account, region, target)
        if status != 200 or not etag:
            return False, status, text
        status, text = rest(
            "cloudfront",
            account,
            region,
            "DELETE",
            target,
            "",
            {"If-Match": etag},
        )
        return status == 204, status, text

    return run


def _cf_update_distribution(params, account, region, call, rest):
    target = _cf_path("/2020-05-31/distribution/{Id}", params, ("Id",))
    status, text, etag = _cf_raw_get(rest, account, region, target + "/config")
    if status != 200 or not etag:
        return False, status, text
    try:
        root = DefusedTree.fromstring(text, forbid_dtd=True)
    except Exception as exc:
        return False, status, f"<Message>Could not read the distribution config: {exc}</Message>"

    def direct(name):
        return next((child for child in root if _cf_local(child) == name), None)

    changed = False
    enabled = params.get("Enabled")
    if enabled is not None and str(enabled).strip() != "":
        element = direct("Enabled")
        if element is None:
            element = SubElement(root, "Enabled")
        element.text = "true" if _cf_flag(enabled) else "false"
        changed = True
    if "Comment" in params and params.get("Comment") is not None:
        element = direct("Comment")
        if element is None:
            element = SubElement(root, "Comment")
        element.text = str(params.get("Comment"))
        changed = True
    if not changed:
        raise ValueError("Enabled or Comment is required")
    body = tostring(root, encoding="unicode")
    status, text = rest(
        "cloudfront",
        account,
        region,
        "PUT",
        target + "/config",
        body,
        {"If-Match": etag},
    )
    return status == 200, status, text


def _cf_publish_function(params, account, region, call, rest):
    source = _cf_path("/2020-05-31/function/{Name}", params, ("Name",))
    status, text, etag = _cf_raw_get(rest, account, region, source)
    if status != 200 or not etag:
        return False, status, text
    status, text = rest(
        "cloudfront",
        account,
        region,
        "POST",
        source + "/publish",
        "",
        {"If-Match": etag},
    )
    return status == 200, status, text


def _cf_paths(value):
    if isinstance(value, (list, tuple)):
        raw = [str(item) for item in value]
    else:
        raw = re.split(r"[\n,]+", str(value or ""))
    return [item.strip() for item in raw if item.strip()]


def _cf_invalidation_body(params):
    paths = _cf_paths(params.get("Paths"))
    if not paths:
        raise ValueError("at least one path is required")
    reference = str(params.get("CallerReference") or "").strip()
    if not reference:
        reference = f"console-{int(time.time() * 1000)}"
    items = "".join(f"<Path>{_cf_escape(path)}</Path>" for path in paths)
    return (
        "<InvalidationBatch>"
        f"<Paths><Quantity>{len(paths)}</Quantity><Items>{items}</Items></Paths>"
        f"<CallerReference>{_cf_escape(reference)}</CallerReference>"
        "</InvalidationBatch>"
    )


def _cf_oac_create_body(params):
    name = str(params.get("Name") or "").strip()
    if not name:
        raise ValueError("Name is required")
    origin_type = str(
        params.get("OriginType") or params.get("OriginAccessControlOriginType") or "s3"
    ).strip()
    behavior = str(params.get("SigningBehavior") or "always").strip()
    protocol = str(params.get("SigningProtocol") or "sigv4").strip()
    description = str(params.get("Description") or "").strip()
    return (
        "<OriginAccessControlConfig>"
        f"<Name>{_cf_escape(name)}</Name>"
        f"<Description>{_cf_escape(description)}</Description>"
        f"<OriginAccessControlOriginType>{_cf_escape(origin_type)}</OriginAccessControlOriginType>"
        f"<SigningBehavior>{_cf_escape(behavior)}</SigningBehavior>"
        f"<SigningProtocol>{_cf_escape(protocol)}</SigningProtocol>"
        "</OriginAccessControlConfig>"
    )


def _cf_update_oac(params, account, region, call, rest):
    target = _cf_path("/2020-05-31/origin-access-control/{Id}", params, ("Id",))
    status, text, etag = _cf_raw_get(rest, account, region, target + "/config")
    if status != 200 or not etag:
        return False, status, text
    try:
        root = DefusedTree.fromstring(text, forbid_dtd=True)
    except Exception as exc:
        return False, status, f"<Message>Could not read the origin access control: {exc}</Message>"
    fields = (
        ("Name", ("Name",)),
        ("Description", ("Description",)),
        ("OriginAccessControlOriginType", ("OriginAccessControlOriginType", "OriginType")),
        ("SigningBehavior", ("SigningBehavior",)),
        ("SigningProtocol", ("SigningProtocol",)),
    )
    changed = False
    for tag, names in fields:
        supplied = None
        for name in names:
            if name in params and params.get(name) is not None and (
                tag == "Description" or str(params.get(name)).strip() != ""
            ):
                supplied = str(params.get(name)).strip()
                break
        if supplied is None:
            continue
        child = next((item for item in root if _cf_local(item) == tag), None)
        if child is None:
            child = SubElement(root, tag)
        child.text = supplied
        changed = True
    if not changed:
        raise ValueError("at least one origin access control field is required")
    body = tostring(root, encoding="unicode")
    status, text = rest(
        "cloudfront",
        account,
        region,
        "PUT",
        target + "/config",
        body,
        {"If-Match": etag},
    )
    return status == 200, status, text


def _cf_tags_body(params):
    entries = []
    for item in str(params.get("Tags") or "").split(","):
        key, _, value = item.partition("=")
        if key.strip():
            entries.append((key.strip(), value.strip()))
    if not entries:
        raise ValueError("Tags needs at least one key=value pair")
    items = "".join(
        f"<Tag><Key>{_cf_escape(key)}</Key><Value>{_cf_escape(value)}</Value></Tag>"
        for key, value in entries
    )
    return f"<Tags><Items>{items}</Items></Tags>"


def _cf_untag_body(params):
    keys = [item.strip() for item in str(params.get("Keys") or "").split(",") if item.strip()]
    if not keys:
        raise ValueError("Keys is required")
    items = "".join(f"<Key>{_cf_escape(key)}</Key>" for key in keys)
    return f"<Tags><Items>{items}</Items></Tags>"


def _cf_child(element, name):
    return next((child for child in element if _cf_local(child) == name), None)


def _cf_set_text(element, name, value):
    child = _cf_child(element, name)
    if child is None:
        child = SubElement(element, name)
    child.text = str(value)
    return child


def _cf_set_policy_items(block, items_tag, item_tag, values):
    container = _cf_child(block, items_tag)
    if container is None:
        container = SubElement(block, items_tag)
    for child in list(container):
        container.remove(child)
    SubElement(container, "Quantity").text = str(len(values))
    if values:
        items = SubElement(container, "Items")
        for value in values:
            SubElement(items, item_tag).text = value


def _cf_policy_name(root, params, create):
    supplied = params.get("Name")
    if supplied is None and not create:
        return False
    name = str(supplied or "").strip()
    if not name:
        raise ValueError("Name is required")
    _cf_set_text(root, "Name", name)
    return True


def _cf_set_behaviors(root, params, create, blocks, parent=None):
    target = root if parent is None else parent
    changed = False
    for block_tag, behavior_tag, items_tag, behavior_key, items_key in blocks:
        block = _cf_child(target, block_tag)
        behavior = params.get(behavior_key)
        items_supplied = items_key in params and params.get(items_key) is not None
        if block is None:
            if not create and behavior is None and not items_supplied:
                continue
            block = SubElement(target, block_tag)
        if behavior is not None and str(behavior).strip():
            _cf_set_text(block, behavior_tag, str(behavior).strip())
            changed = True
        elif create and _cf_child(block, behavior_tag) is None:
            _cf_set_text(block, behavior_tag, "none")
        if items_supplied:
            _cf_set_policy_items(block, items_tag, "Name", _cf_paths(params.get(items_key)))
            changed = True
        elif create and _cf_child(block, items_tag) is None:
            _cf_set_policy_items(block, items_tag, "Name", [])
    return changed


_POLICY_BEHAVIOURS = (
    ("HeadersConfig", "HeaderBehavior", "Headers", "HeaderBehavior", "Headers"),
    ("CookiesConfig", "CookieBehavior", "Cookies", "CookieBehavior", "Cookies"),
    ("QueryStringsConfig", "QueryStringBehavior", "QueryStrings", "QueryStringBehavior", "QueryStrings"),
)


def _cf_apply_origin_request_policy(root, params, create=False):
    changed = _cf_policy_name(root, params, create)
    if create or ("Comment" in params and params.get("Comment") is not None):
        _cf_set_text(root, "Comment", str(params.get("Comment") or ""))
        changed = True
    if _cf_set_behaviors(root, params, create, _POLICY_BEHAVIOURS):
        changed = True
    return changed


def _cf_apply_response_headers_policy(root, params, create=False):
    changed = _cf_policy_name(root, params, create)
    if create or ("Comment" in params and params.get("Comment") is not None):
        _cf_set_text(root, "Comment", str(params.get("Comment") or ""))
        changed = True
    return changed


def _cf_apply_cache_policy(root, params, create=False):
    changed = _cf_policy_name(root, params, create)
    if create or ("Comment" in params and params.get("Comment") is not None):
        _cf_set_text(root, "Comment", str(params.get("Comment") or ""))
        changed = True
    for tag in ("MinTTL", "DefaultTTL", "MaxTTL"):
        raw = params.get(tag)
        if raw is not None and str(raw).strip() != "":
            try:
                value = int(str(raw).strip())
            except ValueError as exc:
                raise ValueError(f"{tag} must be an integer") from exc
            if value < 0:
                raise ValueError(f"{tag} must not be negative")
            _cf_set_text(root, tag, value)
            changed = True
        elif create and tag == "MinTTL" and _cf_child(root, tag) is None:
            _cf_set_text(root, tag, 0)
    keys = (
        "HeaderBehavior", "Headers", "CookieBehavior", "Cookies",
        "QueryStringBehavior", "QueryStrings",
        "EnableAcceptEncodingGzip", "EnableAcceptEncodingBrotli",
    )
    supplied = any(key in params and params.get(key) is not None for key in keys)
    if create or supplied:
        params_el = _cf_child(root, "ParametersInCacheKeyAndForwardedToOrigin")
        if params_el is None:
            params_el = SubElement(root, "ParametersInCacheKeyAndForwardedToOrigin")
        if _cf_set_behaviors(root, params, create, _POLICY_BEHAVIOURS, parent=params_el):
            changed = True
        for flag in ("EnableAcceptEncodingGzip", "EnableAcceptEncodingBrotli"):
            raw = params.get(flag)
            if raw is not None and str(raw).strip() != "":
                _cf_set_text(params_el, flag, "true" if _cf_flag(raw) else "false")
                changed = True
            elif create and _cf_child(params_el, flag) is None:
                _cf_set_text(params_el, flag, "false")
    return changed


def _cf_create_policy(root_tag, path_template, apply):
    def run(params, account, region, call, rest):
        root = Element(root_tag)
        apply(root, params, True)
        body = tostring(root, encoding="unicode")
        status, text = rest("cloudfront", account, region, "POST", path_template, body)
        return status in (200, 201), status, text

    return run


def _cf_update_policy(path_template, apply):
    def run(params, account, region, call, rest):
        target = _cf_path(path_template, params, ("Id",))
        status, text, etag = _cf_raw_get(rest, account, region, target + "/config")
        if status != 200 or not etag:
            return False, status, text
        try:
            root = DefusedTree.fromstring(text, forbid_dtd=True)
        except Exception as exc:
            return False, status, f"<Message>Could not read the policy configuration: {exc}</Message>"
        if not apply(root, params, False):
            raise ValueError("at least one policy field is required")
        body = tostring(root, encoding="unicode")
        status, text = rest(
            "cloudfront",
            account,
            region,
            "PUT",
            target,
            body,
            {"If-Match": etag},
        )
        return status == 200, status, text

    return run


# --- ACM console builders: JSON 1.1 under the CertificateManager target prefix. ---

ACM_TARGET = "CertificateManager."


def _acm_list(value):
    """A list from one form field: a JSON array, or comma- or newline-separated names."""
    if isinstance(value, (list, tuple)):
        items = list(value)
    else:
        raw = str(value or "").strip()
        if raw.startswith("["):
            items = json.loads(raw)
        else:
            items = re.split(r"[,\n]", raw)
    return [str(item).strip() for item in items if str(item).strip()]


def _acm_pairs(value):
    """Tag key/value pairs from `key=value` text, a JSON object or a list of tag objects."""
    if isinstance(value, dict):
        return [(str(key).strip(), str(val).strip()) for key, val in value.items()]
    if isinstance(value, (list, tuple)):
        pairs = []
        for item in value:
            if isinstance(item, dict):
                key = item.get("Key", item.get("key", ""))
                val = item.get("Value", item.get("value", ""))
                pairs.append((str(key).strip(), str(val).strip()))
            else:
                key, _, val = str(item).partition("=")
                pairs.append((key.strip(), val.strip()))
        return [(key, val) for key, val in pairs if key]
    raw = str(value or "").strip()
    if raw.startswith(("{", "[")):
        return _acm_pairs(json.loads(raw))
    pairs = []
    for part in re.split(r"[,\n]", raw):
        key, sep, val = part.partition("=")
        if sep and key.strip():
            pairs.append((key.strip(), val.strip()))
    return pairs


def _acm_tags(value):
    return [{"Key": key, "Value": val} for key, val in _acm_pairs(value)]


def _acm_tag_keys(value):
    keys = []
    for item in _acm_list(value):
        key = item.partition("=")[0].strip()
        if key:
            keys.append(key)
    return keys


def _acm_request_body(params):
    body = {"DomainName": str(params["DomainName"]).strip()}
    names = _acm_list(params.get("SubjectAlternativeNames"))
    if names:
        body["SubjectAlternativeNames"] = names
    for name in ("ValidationMethod", "KeyAlgorithm"):
        value = str(params.get(name) or "").strip().upper()
        if value:
            body[name] = value
    options = {}
    transparency = str(
        params.get("CertificateTransparencyLoggingPreference") or ""
    ).strip().upper()
    if transparency:
        options["CertificateTransparencyLoggingPreference"] = transparency
    export = str(params.get("Export") or "").strip().upper()
    if export:
        options["Export"] = export
    if options:
        body["Options"] = options
    tags = _acm_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    return body


def _acm_import_body(params):
    body = {"Certificate": params["Certificate"], "PrivateKey": params["PrivateKey"]}
    arn = str(params.get("CertificateArn") or "").strip()
    if arn:
        body["CertificateArn"] = arn
    chain = str(params.get("CertificateChain") or "")
    if chain.strip():
        body["CertificateChain"] = chain
    tags = _acm_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    return body


def _acm_options_body(params):
    options = {}
    transparency = str(
        params.get("CertificateTransparencyLoggingPreference") or ""
    ).strip().upper()
    if transparency:
        options["CertificateTransparencyLoggingPreference"] = transparency
    if not options:
        raise ValueError(
            "CertificateTransparencyLoggingPreference is required"
        )
    return {"CertificateArn": params["CertificateArn"], "Options": options}


def _acm_list_body(params):
    body = {}
    statuses = _acm_list(params.get("CertificateStatuses"))
    if statuses:
        body["CertificateStatuses"] = [status.upper() for status in statuses]
    max_items = str(params.get("MaxItems") or "").strip()
    if max_items:
        body["MaxItems"] = int(max_items)
    token = str(params.get("NextToken") or "").strip()
    if token:
        body["NextToken"] = token
    return body


def _acm_add_tags_body(params):
    tags = _acm_tags(params.get("Tags"))
    if not tags:
        raise ValueError("at least one tag is required")
    return {"CertificateArn": params["CertificateArn"], "Tags": tags}


def _acm_remove_tags_body(params):
    keys = _acm_tag_keys(params.get("TagKeys") or params.get("Tags"))
    if not keys:
        raise ValueError("at least one tag key is required")
    return {
        "CertificateArn": params["CertificateArn"],
        "Tags": [{"Key": key} for key in keys],
    }


def _acm_resend_body(params):
    return {
        "CertificateArn": params["CertificateArn"],
        "Domain": str(params["Domain"]).strip(),
        "ValidationDomain": str(params["ValidationDomain"]).strip(),
    }


def _acm(action, build=None, names=()):
    """One ACM JSON 1.1 call under the `CertificateManager` target prefix."""
    return _json("acm", ACM_TARGET + action, names=names, build=build)


SM_TARGET = "secretsmanager."


def _sm_bool(value):
    if isinstance(value, bool):
        return value
    text = str(value or "").strip().lower()
    if text in ("true", "1", "yes", "on"):
        return True
    if text in ("false", "0", "no", "off"):
        return False
    return None


def _sm_int(value):
    text = str(value or "").strip()
    return int(text) if text else None


def _sm_list(value):
    if isinstance(value, (list, tuple)):
        items = list(value)
    else:
        raw = str(value or "").strip()
        if raw.startswith("["):
            items = json.loads(raw)
        else:
            items = re.split(r"[,\n]", raw)
    return [str(item).strip() for item in items if str(item).strip()]


def _sm_tags(value):
    return _acm_tags(value)


def _sm_tag_keys(value):
    keys = []
    for item in _sm_list(value):
        key = item.partition("=")[0].strip()
        if key:
            keys.append(key)
    return keys


def _sm_regions(value):
    """Replica entries from a JSON array or comma-separated `region` / `region=kms` text."""
    if isinstance(value, (list, tuple)):
        entries = []
        for item in value:
            if isinstance(item, dict):
                region = str(item.get("Region") or "").strip()
                kms = str(item.get("KmsKeyId") or "").strip()
                if region:
                    entries.append({"Region": region, **({"KmsKeyId": kms} if kms else {})})
            elif str(item).strip():
                entries.append({"Region": str(item).strip()})
        return entries
    raw = str(value or "").strip()
    if not raw:
        return []
    if raw.startswith("["):
        return _sm_regions(json.loads(raw))
    entries = []
    for part in re.split(r"[,\n]", raw):
        region, _, kms = part.partition("=")
        region = region.strip()
        if region:
            entries.append({"Region": region, **({"KmsKeyId": kms.strip()} if kms.strip() else {})})
    return entries


def _sm_secret_body(params):
    return {"SecretId": str(params["SecretId"]).strip()}


def _sm_create_body(params):
    body = {"Name": str(params["Name"]).strip()}
    for name in ("Description", "KmsKeyId", "SecretString", "SecretBinary", "ClientRequestToken"):
        value = params.get(name)
        if value is not None and (not isinstance(value, str) or value != ""):
            body[name] = value
    tags = _sm_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    lambda_arn = str(params.get("RotationLambdaARN") or "").strip()
    if lambda_arn:
        body["RotationLambdaARN"] = lambda_arn
    days = _sm_int(params.get("AutomaticallyAfterDays"))
    if days is not None:
        body["RotationRules"] = {"AutomaticallyAfterDays": days}
    return body


def _sm_update_body(params):
    body = _sm_secret_body(params)
    if "Description" in params:
        body["Description"] = str(params.get("Description") or "")
    kms = str(params.get("KmsKeyId") or "").strip()
    if kms:
        body["KmsKeyId"] = kms
    for name in ("SecretString", "SecretBinary"):
        value = params.get(name)
        if value is not None and (not isinstance(value, str) or value != ""):
            body[name] = value
    return body


def _sm_get_value_body(params):
    body = _sm_secret_body(params)
    for name in ("VersionId", "VersionStage"):
        value = str(params.get(name) or "").strip()
        if value:
            body[name] = value
    return body


def _sm_put_value_body(params):
    body = _sm_secret_body(params)
    for name in ("SecretString", "SecretBinary"):
        value = params.get(name)
        if value is not None and (not isinstance(value, str) or value != ""):
            body[name] = value
    stages = _sm_list(params.get("VersionStages"))
    if stages:
        body["VersionStages"] = stages
    token = str(params.get("ClientRequestToken") or "").strip()
    if token:
        body["ClientRequestToken"] = token
    return body


def _sm_delete_body(params):
    body = _sm_secret_body(params)
    force = _sm_bool(params.get("ForceDeleteWithoutRecovery"))
    if force is not None:
        body["ForceDeleteWithoutRecovery"] = force
    window = _sm_int(params.get("RecoveryWindowInDays"))
    if window is not None:
        body["RecoveryWindowInDays"] = window
    return body


def _sm_rotate_body(params):
    body = _sm_secret_body(params)
    lambda_arn = str(params.get("RotationLambdaARN") or "").strip()
    if lambda_arn:
        body["RotationLambdaARN"] = lambda_arn
    days = _sm_int(params.get("AutomaticallyAfterDays"))
    if days is not None:
        body["RotationRules"] = {"AutomaticallyAfterDays": days}
    immediately = _sm_bool(params.get("RotateImmediately"))
    if immediately is not None:
        body["RotateImmediately"] = immediately
    return body


def _sm_update_stage_body(params):
    body = _sm_secret_body(params)
    body["VersionStage"] = str(params["VersionStage"]).strip()
    for name in ("MoveToVersionId", "RemoveFromVersionId"):
        value = str(params.get(name) or "").strip()
        if value:
            body[name] = value
    return body


def _sm_list_body(params):
    body = {}
    include = _sm_bool(params.get("IncludePlannedDeletion"))
    if include is not None:
        body["IncludePlannedDeletion"] = include
    max_results = _sm_int(params.get("MaxResults"))
    if max_results is not None:
        body["MaxResults"] = max_results
    token = str(params.get("NextToken") or "").strip()
    if token:
        body["NextToken"] = token
    raw = str(params.get("Filters") or "").strip()
    if raw:
        body["Filters"] = json.loads(raw) if raw.startswith("[") else None
        if body["Filters"] is None:
            raise ValueError("Filters must be a JSON array")
    return body


def _sm_versions_body(params):
    body = _sm_secret_body(params)
    max_results = _sm_int(params.get("MaxResults"))
    if max_results is not None:
        body["MaxResults"] = max_results
    token = str(params.get("NextToken") or "").strip()
    if token:
        body["NextToken"] = token
    deprecated = _sm_bool(params.get("IncludeDeprecated"))
    if deprecated is not None:
        body["IncludeDeprecated"] = deprecated
    return body


def _sm_replicate_body(params):
    body = _sm_secret_body(params)
    regions = _sm_regions(
        params.get("AddReplicaRegions") or params.get("Regions") or params.get("Region")
    )
    if regions:
        body["AddReplicaRegions"] = regions
    force = _sm_bool(params.get("ForceOverwriteReplicaSecret"))
    if force is not None:
        body["ForceOverwriteReplicaSecret"] = force
    return body


def _sm_remove_regions_body(params):
    body = _sm_secret_body(params)
    regions = _sm_list(params.get("RemoveReplicaRegions") or params.get("Region"))
    if regions:
        body["RemoveReplicaRegions"] = regions
    return body


def _sm_tag_body(params):
    tags = _sm_tags(params.get("Tags"))
    if not tags:
        raise ValueError("at least one tag is required")
    body = _sm_secret_body(params)
    body["Tags"] = tags
    return body


def _sm_untag_body(params):
    keys = _sm_tag_keys(params.get("TagKeys") or params.get("Tags"))
    if not keys:
        raise ValueError("at least one tag key is required")
    body = _sm_secret_body(params)
    body["TagKeys"] = keys
    return body


def _sm_policy_body(params):
    policy = params.get("ResourcePolicy")
    if isinstance(policy, (dict, list)):
        policy = json.dumps(policy)
    body = _sm_secret_body(params)
    body["ResourcePolicy"] = str(policy or "").strip()
    block = _sm_bool(params.get("BlockPublicPolicy"))
    if block is not None:
        body["BlockPublicPolicy"] = block
    return body


def _sm_validate_policy_body(params):
    policy = params.get("ResourcePolicy")
    if isinstance(policy, (dict, list)):
        policy = json.dumps(policy)
    body = {"ResourcePolicy": str(policy or "").strip()}
    secret_id = str(params.get("SecretId") or "").strip()
    if secret_id:
        body["SecretId"] = secret_id
    block = _sm_bool(params.get("BlockPublicPolicy"))
    if block is not None:
        body["BlockPublicPolicy"] = block
    return body


def _sm_random_password_body(params):
    body = {}
    length = _sm_int(params.get("PasswordLength"))
    if length is not None:
        body["PasswordLength"] = length
    exclude = str(params.get("ExcludeCharacters") or "")
    if exclude:
        body["ExcludeCharacters"] = exclude
    for name in (
        "ExcludeNumbers",
        "ExcludePunctuation",
        "ExcludeUppercase",
        "ExcludeLowercase",
        "IncludeSpace",
        "RequireEachIncludedType",
    ):
        value = _sm_bool(params.get(name))
        if value is not None:
            body[name] = value
    return body


def _sm(action, build=None, names=()):
    """One Secrets Manager JSON 1.0 call under the `secretsmanager` target prefix."""
    return _json("secretsmanager", SM_TARGET + action, names=names, build=build)


# --- KMS console builders: JSON 1.1 under the TrentService target prefix. ---

KMS_TARGET = "TrentService."


def _kms_list(value):
    """A list from one form field: a JSON array, or comma- or newline-separated names."""
    if isinstance(value, (list, tuple)):
        items = list(value)
    else:
        raw = str(value or "").strip()
        if raw.startswith("["):
            items = json.loads(raw)
        else:
            items = re.split(r"[,\n]", raw)
    return [str(item).strip() for item in items if str(item).strip()]


def _kms_pairs(value):
    """KMS tags from `key=value` text, a JSON object or a list of tag objects."""
    if isinstance(value, dict):
        pairs = [(str(key).strip(), str(val).strip()) for key, val in value.items()]
    elif isinstance(value, (list, tuple)):
        pairs = []
        for item in value:
            if isinstance(item, dict):
                key = item.get("TagKey", item.get("Key", item.get("key", "")))
                val = item.get("TagValue", item.get("Value", item.get("value", "")))
                pairs.append((str(key).strip(), str(val).strip()))
            else:
                key, _, val = str(item).partition("=")
                pairs.append((key.strip(), val.strip()))
    else:
        raw = str(value or "").strip()
        if raw.startswith(("{", "[")):
            return _kms_pairs(json.loads(raw))
        pairs = []
        for part in re.split(r"[,\n]", raw):
            key, sep, val = part.partition("=")
            if sep and key.strip():
                pairs.append((key.strip(), val.strip()))
    return [(key, val) for key, val in pairs if key]


def _kms_tags(value):
    return [{"TagKey": key, "TagValue": val} for key, val in _kms_pairs(value)]


def _kms_alias(value):
    """An alias name, with the required `alias/` prefix added when it is missing."""
    name = str(value or "").strip()
    return name if name.startswith("alias/") else "alias/" + name


def _kms_bool(value):
    return str(value or "").strip().lower() in ("true", "yes", "1", "on")


def _kms_int(value, label):
    raw = str(value or "").strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError as exc:
        raise ValueError(f"{label} must be a number") from exc


def _kms_list_body(params):
    body = {}
    limit = _kms_int(params.get("Limit"), "Limit")
    if limit is not None:
        body["Limit"] = limit
    marker = str(params.get("Marker") or "").strip()
    if marker:
        body["Marker"] = marker
    return body


def _kms_key_body(params):
    body = {"KeyId": str(params["KeyId"]).strip()}
    limit = _kms_int(params.get("Limit"), "Limit")
    if limit is not None:
        body["Limit"] = limit
    marker = str(params.get("Marker") or "").strip()
    if marker:
        body["Marker"] = marker
    return body


def _kms_create_key_body(params):
    body = {}
    for name in ("Description", "KeySpec", "KeyUsage", "Origin"):
        value = str(params.get(name) or "").strip()
        if value:
            body[name] = value
    if _kms_bool(params.get("MultiRegion")):
        body["MultiRegion"] = True
    tags = _kms_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    policy = str(params.get("Policy") or "").strip()
    if policy:
        json.loads(policy)
        body["Policy"] = policy
    if _kms_bool(params.get("BypassPolicyLockoutSafetyCheck")):
        body["BypassPolicyLockoutSafetyCheck"] = True
    return body


def _kms_replicate_key_body(params):
    body = {
        "KeyId": str(params["KeyId"]).strip(),
        "ReplicaRegion": str(params["ReplicaRegion"]).strip(),
    }
    description = str(params.get("Description") or "").strip()
    if description:
        body["Description"] = description
    policy = str(params.get("Policy") or "").strip()
    if policy:
        json.loads(policy)
        body["Policy"] = policy
    tags = _kms_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    return body


def _kms_create_alias_body(params):
    return {
        "AliasName": _kms_alias(params["AliasName"]),
        "TargetKeyId": str(params["TargetKeyId"]).strip(),
    }


def _kms_delete_alias_body(params):
    return {"AliasName": _kms_alias(params["AliasName"])}


def _kms_aliases_body(params):
    body = _kms_list_body(params)
    key_id = str(params.get("KeyId") or "").strip()
    if key_id:
        body["KeyId"] = key_id
    return body


def _kms_update_alias_body(params):
    return {
        "AliasName": _kms_alias(params["AliasName"]),
        "TargetKeyId": str(params["TargetKeyId"]).strip(),
    }


def _kms_description_body(params):
    return {
        "KeyId": str(params["KeyId"]).strip(),
        "Description": str(params.get("Description") or "").strip(),
    }


def _kms_rotation_body(params):
    body = {"KeyId": str(params["KeyId"]).strip()}
    days = _kms_int(params.get("RotationPeriodInDays"), "Rotation period in days")
    if days is not None:
        body["RotationPeriodInDays"] = days
    return body


def _kms_policy_body(params):
    body = {
        "KeyId": str(params["KeyId"]).strip(),
        "PolicyName": str(params.get("PolicyName") or "default").strip() or "default",
    }
    return body


def _kms_put_policy_body(params):
    body = _kms_policy_body(params)
    policy = str(params["Policy"]).strip()
    json.loads(policy)
    body["Policy"] = policy
    if _kms_bool(params.get("BypassPolicyLockoutSafetyCheck")):
        body["BypassPolicyLockoutSafetyCheck"] = True
    return body


def _kms_schedule_deletion_body(params):
    body = {"KeyId": str(params["KeyId"]).strip()}
    days = _kms_int(params.get("PendingWindowInDays"), "Pending window in days")
    if days is not None:
        body["PendingWindowInDays"] = days
    return body


def _kms_tag_resource_body(params):
    tags = _kms_tags(params.get("Tags"))
    if not tags:
        raise ValueError("at least one tag is required")
    return {"KeyId": str(params["KeyId"]).strip(), "Tags": tags}


def _kms_untag_resource_body(params):
    keys = [
        item.partition("=")[0].strip()
        for item in _kms_list(params.get("TagKeys") or params.get("Tags"))
    ]
    keys = [key for key in keys if key]
    if not keys:
        raise ValueError("at least one tag key is required")
    return {"KeyId": str(params["KeyId"]).strip(), "TagKeys": keys}


def _kms_parameters_for_import_body(params):
    return {
        "KeyId": str(params["KeyId"]).strip(),
        "WrappingAlgorithm": str(params.get("WrappingAlgorithm") or "RSAES_OAEP_SHA_256").strip(),
        "WrappingKeySpec": str(params.get("WrappingKeySpec") or "RSA_2048").strip(),
    }


def _kms_import_material_body(params):
    model = str(params.get("ExpirationModel") or "KEY_MATERIAL_DOES_NOT_EXPIRE").strip()
    body = {
        "KeyId": str(params["KeyId"]).strip(),
        "ImportToken": str(params["ImportToken"]).strip(),
        "EncryptedKeyMaterial": str(params["EncryptedKeyMaterial"]).strip(),
        "ExpirationModel": model,
    }
    valid_to = str(params.get("ValidTo") or "").strip()
    if model == "KEY_MATERIAL_EXPIRES":
        if not valid_to:
            raise ValueError("ValidTo is required when the key material expires")
        body["ValidTo"] = _kms_int(valid_to, "ValidTo")
    elif valid_to:
        body["ValidTo"] = _kms_int(valid_to, "ValidTo")
    return body


def _kms_create_grant_body(params):
    operations = _kms_list(params.get("Operations"))
    if not operations:
        raise ValueError("at least one grant operation is required")
    body = {
        "KeyId": str(params["KeyId"]).strip(),
        "GranteePrincipal": str(params["GranteePrincipal"]).strip(),
        "Operations": operations,
    }
    for name in ("Name", "RetiringPrincipal"):
        value = str(params.get(name) or "").strip()
        if value:
            body[name] = value
    if _kms_bool(params.get("DryRun")):
        body["DryRun"] = True
    return body


def _kms_list_grants_body(params):
    body = _kms_key_body(params)
    for name in ("GrantId", "GranteePrincipal"):
        value = str(params.get(name) or "").strip()
        if value:
            body[name] = value
    return body


def _kms_revoke_grant_body(params):
    return {
        "KeyId": str(params["KeyId"]).strip(),
        "GrantId": str(params["GrantId"]).strip(),
    }


def _kms_retire_grant_body(params):
    token = str(params.get("GrantToken") or "").strip()
    if token:
        return {"GrantToken": token}
    key_id = str(params.get("KeyId") or "").strip()
    grant_id = str(params.get("GrantId") or "").strip()
    if not key_id or not grant_id:
        raise ValueError("GrantToken, or KeyId and GrantId, is required")
    return {"KeyId": key_id, "GrantId": grant_id}


def _kms_retire_grant():
    """RetireGrant resolves a bare key ID to its ARN, which the wire requires beside GrantId."""

    def run(params, account, region, call, s3):
        body = _kms_retire_grant_body(params)
        key_id = str(body.get("KeyId") or "")
        if key_id and not key_id.startswith("arn:"):
            status, answer = call(
                account, region, "kms", target=KMS_TARGET + "DescribeKey", body={"KeyId": key_id}
            )
            if status == 200:
                try:
                    arn = json.loads(answer).get("KeyMetadata", {}).get("Arn", "")
                except ValueError:
                    arn = ""
                if arn:
                    body["KeyId"] = arn
        status, text = call(
            account, region, "kms", target=KMS_TARGET + "RetireGrant", body=body
        )
        return status == 200, status, text

    return run


def _kms(action, build=None, names=()):
    """One KMS JSON 1.1 call under the `TrentService` target prefix."""
    return _json("kms", KMS_TARGET + action, names=names, build=build)


# --- EC2 console builders: Query protocol, Action + query params in the body. ---

EC2_VERSION = "2016-11-15"


def _ec2_items(value):
    """A list from one form field: a JSON array, or comma- or newline-separated values."""
    if isinstance(value, (list, tuple)):
        items = list(value)
    else:
        raw = str(value or "").strip()
        if not raw:
            return []
        items = json.loads(raw) if raw.startswith("[") else re.split(r"[,\n]", raw)
    return [str(item).strip() for item in items if str(item).strip()]


def _ec2_tag_pairs(value):
    """EC2 tags from `key=value` text, a JSON object or a list of tag objects."""
    if isinstance(value, str):
        raw = value.strip()
        if raw.startswith("{") or raw.startswith("["):
            value = json.loads(raw)
        else:
            pairs = []
            for part in re.split(r"[,\n]", raw):
                if part.strip():
                    key, _, val = part.partition("=")
                    pairs.append((key.strip(), val.strip()))
            return [{"Key": key, "Value": val} for key, val in pairs if key]
    if isinstance(value, dict):
        pairs = [(str(key).strip(), str(val).strip()) for key, val in value.items()]
    elif isinstance(value, (list, tuple)):
        pairs = []
        for item in value:
            if isinstance(item, dict):
                key = str(item.get("Key") or item.get("key") or "").strip()
                val = str(item.get("Value") or item.get("value") or "").strip()
                pairs.append((key, val))
            else:
                key, _, val = str(item).partition("=")
                pairs.append((key.strip(), val.strip()))
    else:
        pairs = []
    return [{"Key": key, "Value": val} for key, val in pairs if key]


def _ec2_filter_params(value):
    """`Filter.N.Name` / `Filter.N.Value.M` from a JSON array, a JSON object or `name=a,b` lines."""
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return {}
        if raw.startswith("["):
            parsed = json.loads(raw)
        elif raw.startswith("{"):
            parsed = [
                {"Name": key, "Values": val if isinstance(val, list) else [val]}
                for key, val in json.loads(raw).items()
            ]
        else:
            parsed = []
            for line in raw.splitlines():
                if "=" not in line:
                    continue
                name, _, values = line.partition("=")
                parsed.append({"Name": name.strip(), "Values": _ec2_items(values)})
        value = parsed
    sent = {}
    for index, item in enumerate(value or [], 1):
        name = str((item or {}).get("Name") or (item or {}).get("name") or "").strip()
        if not name:
            continue
        sent[f"Filter.{index}.Name"] = name
        values = (item or {}).get("Values", (item or {}).get("values", []))
        if isinstance(values, (str, int)):
            values = [values]
        for position, entry in enumerate(values, 1):
            sent[f"Filter.{index}.Value.{position}"] = str(entry)
    return sent


def _ec2_bool(value):
    return "true" if str(value).lower() in ("true", "1", "yes", "on") else "false"


def _ec2_text(params, name):
    value = params.get(name, "")
    return str(value).strip() if value is not None else ""


def _ec2_field_value(params, name):
    value = params.get(name)
    if value in (None, "") and name.endswith("s"):
        value = params.get(name[:-1])
    return value


def _ec2_query(action, scalars=(), lists=(), filters=False, tags="", tag_specs=None, build=None, ok=(200,)):
    """One EC2 Query call: scalars pass through, list fields become `Name.N`, filters expand."""
    def run(params, account, region, call, s3):
        sent = {}
        for name in scalars:
            value = _ec2_text(params, name)
            if value:
                sent[name] = value
        for entry in lists:
            param_name, query_name = entry if isinstance(entry, tuple) else (entry, entry)
            for index, item in enumerate(_ec2_items(_ec2_field_value(params, param_name)), 1):
                sent[f"{query_name}.{index}"] = item
        if filters:
            sent.update(_ec2_filter_params(params.get("Filters")))
        if tags:
            for index, pair in enumerate(_ec2_tag_pairs(params.get("Tags")), 1):
                sent[f"{tags}.{index}.Key"] = pair["Key"]
                sent[f"{tags}.{index}.Value"] = pair["Value"]
        if tag_specs:
            specs = tag_specs(params) if callable(tag_specs) else [(tag_specs, _ec2_tag_pairs(params.get("Tags")))]
            for index, (resource_type, pairs) in enumerate(specs, 1):
                if not pairs:
                    continue
                sent[f"TagSpecification.{index}.ResourceType"] = resource_type
                for position, pair in enumerate(pairs, 1):
                    sent[f"TagSpecification.{index}.Tag.{position}.Key"] = pair["Key"]
                    sent[f"TagSpecification.{index}.Tag.{position}.Value"] = pair["Value"]
        if build:
            sent.update({key: value for key, value in (build(params) or {}).items() if value not in ("", None)})
        status, body = call(account, region, "ec2", action=action, params=sent, version=EC2_VERSION)
        return status in ok, status, body

    return run


def _ec2_profile_fields(params):
    sent = {}
    for param, key in (
        ("IamInstanceProfileArn", "IamInstanceProfile.Arn"),
        ("IamInstanceProfileName", "IamInstanceProfile.Name"),
    ):
        value = _ec2_text(params, param)
        if value:
            sent[key] = value
    return sent


def _ec2_run_instances(params):
    sent = {}
    for name in (
        "ImageId", "InstanceType", "MinCount", "MaxCount", "KeyName", "UserData",
        "SubnetId", "PrivateIpAddress", "Monitoring",
    ):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for name in ("DisableApiTermination", "EbsOptimized"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = _ec2_bool(value)
    sent.update(_ec2_profile_fields(params))
    for index, item in enumerate(_ec2_items(_ec2_field_value(params, "SecurityGroupIds")), 1):
        sent[f"SecurityGroupId.{index}"] = item
    return sent


def _ec2_profile_association(params):
    sent = {}
    for name in ("InstanceId", "AssociationId"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    sent.update(_ec2_profile_fields(params))
    return sent


def _ec2_sg_rule(params, revoke=False):
    sent = {}
    group = _ec2_text(params, "GroupId")
    if group:
        sent["GroupId"] = group
    if revoke:
        rule_ids = _ec2_items(_ec2_field_value(params, "SecurityGroupRuleIds"))
        if rule_ids:
            for index, rule_id in enumerate(rule_ids, 1):
                sent[f"SecurityGroupRuleId.{index}"] = rule_id
            return sent
    protocol = _ec2_text(params, "IpProtocol")
    if not protocol:
        return sent
    sent["IpPermissions.1.IpProtocol"] = protocol
    for name in ("FromPort", "ToPort"):
        value = _ec2_text(params, name)
        if value:
            sent[f"IpPermissions.1.{name}"] = value
    cidr = _ec2_text(params, "CidrIp")
    if cidr:
        sent["IpPermissions.1.IpRanges.1.CidrIp"] = cidr
        description = _ec2_text(params, "Description")
        if description:
            sent["IpPermissions.1.IpRanges.1.Description"] = description
    cidr6 = _ec2_text(params, "CidrIpv6")
    if cidr6:
        sent["IpPermissions.1.Ipv6Ranges.1.CidrIpv6"] = cidr6
    source = _ec2_text(params, "SourceSecurityGroupId")
    if source:
        sent["IpPermissions.1.UserIdGroupPairs.1.GroupId"] = source
    prefix = _ec2_text(params, "PrefixListId")
    if prefix:
        sent["IpPermissions.1.PrefixListIds.1.PrefixListId"] = prefix
    return sent


def _ec2_image_attribute(params):
    sent = {}
    for name in ("ImageId", "Attribute", "OperationType", "Value"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    if _ec2_text(params, "Description"):
        sent["Description.Value"] = _ec2_text(params, "Description")
    if _ec2_text(params, "ImdsSupport"):
        sent["ImdsSupport.Value"] = _ec2_text(params, "ImdsSupport")
    operation = "Add" if (_ec2_text(params, "OperationType") or "add").lower() == "add" else "Remove"
    index = 1
    for user in _ec2_items(_ec2_field_value(params, "UserIds")):
        sent[f"LaunchPermission.{operation}.{index}.UserId"] = user
        index += 1
    for group in _ec2_items(_ec2_field_value(params, "UserGroups")):
        sent[f"LaunchPermission.{operation}.{index}.Group"] = group
        index += 1
    return sent


def _ec2_vpc_attribute(params):
    sent = {}
    vpc_id = _ec2_text(params, "VpcId")
    if vpc_id:
        sent["VpcId"] = vpc_id
    for name in ("EnableDnsSupport", "EnableDnsHostnames", "EnableNetworkAddressUsageMetrics"):
        value = _ec2_text(params, name)
        if value:
            sent[f"{name}.Value"] = _ec2_bool(value)
    return sent


def _ec2_subnet_attribute(params):
    sent = {}
    subnet_id = _ec2_text(params, "SubnetId")
    if subnet_id:
        sent["SubnetId"] = subnet_id
    for name in ("MapPublicIpOnLaunch", "EnableDns64", "EnableResourceNameDnsARecordOnLaunch",
                 "EnableResourceNameDnsAAAARecordOnLaunch"):
        value = _ec2_text(params, name)
        if value:
            sent[f"{name}.Value"] = _ec2_bool(value)
    hostname_type = _ec2_text(params, "PrivateDnsHostnameTypeOnLaunch")
    if hostname_type:
        sent["PrivateDnsHostnameTypeOnLaunch"] = hostname_type
    return sent


def _ec2_route(params):
    sent = {}
    for name in ("RouteTableId", "DestinationCidrBlock", "DestinationIpv6CidrBlock",
                 "DestinationPrefixListId", "GatewayId", "InstanceId", "NatGatewayId",
                 "TransitGatewayId", "VpcPeeringConnectionId", "NetworkInterfaceId",
                 "EgressOnlyInternetGatewayId", "VpcEndpointId"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    return sent


def _ec2_create_eni(params):
    sent = {}
    for name in ("SubnetId", "Description", "PrivateIpAddress", "InterfaceType",
                 "SecondaryPrivateIpAddressCount"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for index, sg in enumerate(_ec2_items(_ec2_field_value(params, "SecurityGroupIds")), 1):
        sent[f"SecurityGroupId.{index}"] = sg
    return sent


def _ec2_vpc_endpoint(params):
    sent = {}
    for name in ("VpcId", "ServiceName", "VpcEndpointType", "PolicyDocument"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for param, query in (
        ("RouteTableIds", "RouteTableId"),
        ("SubnetIds", "SubnetId"),
        ("SecurityGroupIds", "SecurityGroupId"),
    ):
        for index, item in enumerate(_ec2_items(_ec2_field_value(params, param)), 1):
            sent[f"{query}.{index}"] = item
    value = _ec2_text(params, "PrivateDnsEnabled")
    if value:
        sent["PrivateDnsEnabled"] = _ec2_bool(value)
    return sent


def _ec2_modify_vpc_endpoint(params):
    sent = {}
    for name in ("VpcEndpointId", "PolicyDocument"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for param, query in (
        ("AddRouteTableIds", "AddRouteTableId"),
        ("RemoveRouteTableIds", "RemoveRouteTableId"),
        ("AddSubnetIds", "AddSubnetId"),
        ("RemoveSubnetIds", "RemoveSubnetId"),
        ("AddSecurityGroupIds", "AddSecurityGroupId"),
        ("RemoveSecurityGroupIds", "RemoveSecurityGroupId"),
    ):
        for index, item in enumerate(_ec2_items(_ec2_field_value(params, param)), 1):
            sent[f"{query}.{index}"] = item
    for name in ("ResetPolicy", "PrivateDnsEnabled"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = _ec2_bool(value)
    return sent


def _ec2_prefix_entries(value):
    entries = []
    for item in _ec2_items(value):
        cidr, _, description = item.partition("|")
        if cidr.strip():
            entries.append((cidr.strip(), description.strip()))
    return entries


def _ec2_prefix_list(params):
    sent = {}
    for name in ("PrefixListName", "AddressFamily", "MaxEntries"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for index, (cidr, description) in enumerate(_ec2_prefix_entries(params.get("Entries")), 1):
        sent[f"Entry.{index}.Cidr"] = cidr
        if description:
            sent[f"Entry.{index}.Description"] = description
    return sent


def _ec2_modify_prefix_list(params):
    sent = {}
    for name in ("PrefixListId", "PrefixListName", "MaxEntries"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for index, (cidr, description) in enumerate(_ec2_prefix_entries(params.get("AddEntries")), 1):
        sent[f"AddEntry.{index}.Cidr"] = cidr
        if description:
            sent[f"AddEntry.{index}.Description"] = description
    for index, (cidr, description) in enumerate(_ec2_prefix_entries(params.get("RemoveEntries")), 1):
        sent[f"RemoveEntry.{index}.Cidr"] = cidr
        if description:
            sent[f"RemoveEntry.{index}.Description"] = description
    return sent


DHCP_OPTION_FIELDS = (
    ("DomainName", "domain-name"),
    ("DomainNameServers", "domain-name-servers"),
    ("NtpServers", "ntp-servers"),
    ("NetBiosNameServers", "netbios-name-servers"),
    ("NetBiosNodeType", "netbios-node-type"),
    ("Ipv6AddressPreferredLeaseTime", "ipv6-address-preferred-lease-time"),
)


def _ec2_dhcp_options(params):
    sent = {}
    configs = params.get("DhcpConfigurations")
    if isinstance(configs, str):
        raw = configs.strip()
        if raw.startswith("["):
            configs = json.loads(raw)
        elif raw.startswith("{"):
            configs = [
                {"Key": key, "Values": val if isinstance(val, list) else [val]}
                for key, val in json.loads(raw).items()
            ]
        else:
            configs = []
            for line in raw.splitlines():
                name, _, values = line.partition("=")
                configs.append({"Key": name.strip(), "Values": _ec2_items(values)})
    if not configs:
        configs = []
        for param, key in DHCP_OPTION_FIELDS:
            value = _ec2_text(params, param)
            if value:
                configs.append({"Key": key, "Values": _ec2_items(value)})
    for index, config in enumerate(configs or [], 1):
        key = str((config or {}).get("Key") or (config or {}).get("key") or "").strip()
        if not key:
            continue
        sent[f"DhcpConfiguration.{index}.Key"] = key
        values = (config or {}).get("Values", (config or {}).get("values", []))
        if isinstance(values, str):
            values = [values]
        for position, entry in enumerate(values, 1):
            sent[f"DhcpConfiguration.{index}.Value.{position}"] = str(entry)
    return sent


def _ec2_flow_logs(params):
    sent = {}
    for name in ("ResourceType", "TrafficType", "LogDestinationType", "LogDestination",
                 "LogGroupName", "DeliverLogsPermissionArn", "DeliverCrossAccountRole",
                 "MaxAggregationInterval", "LogFormat"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for index, resource in enumerate(_ec2_items(_ec2_field_value(params, "ResourceIds")), 1):
        sent[f"ResourceId.{index}"] = resource
    return sent


def _ec2_nacl_entry(params):
    sent = {}
    for name in ("NetworkAclId", "RuleNumber", "Protocol", "RuleAction", "CidrBlock", "Ipv6CidrBlock"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    egress = _ec2_text(params, "Egress")
    if egress:
        sent["Egress"] = _ec2_bool(egress)
    for param, query in (("IcmpCode", "Icmp.Code"), ("IcmpType", "Icmp.Type"),
                         ("PortFrom", "PortRange.From"), ("PortTo", "PortRange.To")):
        value = _ec2_text(params, param)
        if value:
            sent[query] = value
    return sent


def _ec2_launch_template(params):
    sent = {}
    for name in ("LaunchTemplateId", "LaunchTemplateName", "VersionDescription", "SourceVersion"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for param, key in (
        ("ImageId", "LaunchTemplateData.ImageId"),
        ("InstanceType", "LaunchTemplateData.InstanceType"),
        ("KeyName", "LaunchTemplateData.KeyName"),
        ("UserData", "LaunchTemplateData.UserData"),
        ("IamInstanceProfileArn", "LaunchTemplateData.IamInstanceProfile.Arn"),
        ("IamInstanceProfileName", "LaunchTemplateData.IamInstanceProfile.Name"),
    ):
        value = _ec2_text(params, param)
        if value:
            sent[key] = value
    for index, sg in enumerate(_ec2_items(_ec2_field_value(params, "SecurityGroupIds")), 1):
        sent[f"LaunchTemplateData.SecurityGroupId.{index}"] = sg
    return sent


def _ec2_create_fleet(params):
    sent = {}
    for name in ("Type", "TargetCapacity"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for param, key in (
        ("TotalTargetCapacity", "TargetCapacitySpecification.TotalTargetCapacity"),
        ("DefaultTargetCapacityType", "TargetCapacitySpecification.DefaultTargetCapacityType"),
        ("OnDemandTargetCapacity", "TargetCapacitySpecification.OnDemandTargetCapacity"),
        ("SpotTargetCapacity", "TargetCapacitySpecification.SpotTargetCapacity"),
        ("TargetCapacityUnitType", "TargetCapacitySpecification.TargetCapacityUnitType"),
        ("LaunchTemplateId", "LaunchTemplateConfigs.1.LaunchTemplateSpecification.LaunchTemplateId"),
        ("LaunchTemplateName", "LaunchTemplateConfigs.1.LaunchTemplateSpecification.LaunchTemplateName"),
        ("LaunchTemplateVersion", "LaunchTemplateConfigs.1.LaunchTemplateSpecification.Version"),
    ):
        value = _ec2_text(params, param)
        if value:
            sent[key] = value
    return sent


def _ec2_va_trust_provider(params):
    sent = {}
    for name in ("TrustProviderType", "UserTrustProviderType", "DeviceTrustProviderType",
                 "PolicyReferenceName", "Description"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for param, key in (
        ("Issuer", "OidcOptions.Issuer"),
        ("AuthorizationEndpoint", "OidcOptions.AuthorizationEndpoint"),
        ("TokenEndpoint", "OidcOptions.TokenEndpoint"),
        ("UserInfoEndpoint", "OidcOptions.UserInfoEndpoint"),
        ("ClientId", "OidcOptions.ClientId"),
        ("ClientSecret", "OidcOptions.ClientSecret"),
        ("Scope", "OidcOptions.Scope"),
        ("TenantId", "DeviceOptions.TenantId"),
        ("PublicSigningKeyUrl", "DeviceOptions.PublicSigningKeyUrl"),
    ):
        value = _ec2_text(params, param)
        if value:
            sent[key] = value
    return sent


def _ec2_va_logging(params):
    sent = {}
    instance = _ec2_text(params, "VerifiedAccessInstanceId")
    if instance:
        sent["VerifiedAccessInstanceId"] = instance
    for param, key in (
        ("IncludeTrustContext", "AccessLogs.IncludeTrustContext"),
        ("LogVersion", "AccessLogs.LogVersion"),
        ("S3Enabled", "AccessLogs.S3.Enabled"),
        ("S3BucketName", "AccessLogs.S3.BucketName"),
        ("S3Prefix", "AccessLogs.S3.Prefix"),
        ("S3BucketOwner", "AccessLogs.S3.BucketOwner"),
        ("CloudWatchEnabled", "AccessLogs.CloudWatchLogs.Enabled"),
        ("CloudWatchLogGroup", "AccessLogs.CloudWatchLogs.LogGroup"),
        ("FirehoseEnabled", "AccessLogs.KinesisDataFirehose.Enabled"),
        ("FirehoseDeliveryStream", "AccessLogs.KinesisDataFirehose.DeliveryStream"),
    ):
        value = _ec2_text(params, param)
        if value:
            sent[key] = _ec2_bool(value) if param.endswith("Enabled") or param == "IncludeTrustContext" else value
    return sent


def _ec2_va_endpoint(params):
    sent = {}
    for name in ("VerifiedAccessEndpointId", "VerifiedAccessGroupId", "EndpointType", "AttachmentType",
                 "DomainCertificateArn", "ApplicationDomain", "EndpointDomainPrefix", "Description",
                 "PolicyDocument"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for index, sg in enumerate(_ec2_items(_ec2_field_value(params, "SecurityGroupIds")), 1):
        sent[f"SecurityGroupId.{index}"] = sg
    for param, key in (
        ("NetworkInterfaceId", "NetworkInterfaceOptions.NetworkInterfaceId"),
        ("NetworkInterfaceProtocol", "NetworkInterfaceOptions.Protocol"),
        ("NetworkInterfacePort", "NetworkInterfaceOptions.Port"),
        ("LoadBalancerArn", "LoadBalancerOptions.LoadBalancerArn"),
        ("LoadBalancerProtocol", "LoadBalancerOptions.Protocol"),
        ("LoadBalancerPort", "LoadBalancerOptions.Port"),
    ):
        value = _ec2_text(params, param)
        if value:
            sent[key] = value
    return sent


def _ec2_tgw(params):
    sent = {}
    for name in ("TransitGatewayId", "Description"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for name in ("AmazonSideAsn", "AutoAcceptSharedAttachments", "DefaultRouteTableAssociation",
                 "DefaultRouteTablePropagation", "VpnEcmpSupport", "DnsSupport",
                 "MulticastSupport", "SecurityGroupReferencingSupport"):
        value = _ec2_text(params, name)
        if value:
            sent[f"Options.{name}"] = value
    return sent


def _ec2_tgw_attachment(params):
    sent = {}
    for name in ("TransitGatewayId", "VpcId", "TransitGatewayAttachmentId"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    for param, query in (("SubnetIds", "SubnetIds"), ("AddSubnetIds", "AddSubnetIds"),
                         ("RemoveSubnetIds", "RemoveSubnetIds")):
        for index, item in enumerate(_ec2_items(_ec2_field_value(params, param)), 1):
            sent[f"{query}.{index}"] = item
    return sent


def _ec2_vpn_connection(params):
    sent = {}
    for name in ("Type", "CustomerGatewayId", "VpnGatewayId", "TransitGatewayId"):
        value = _ec2_text(params, name)
        if value:
            sent[name] = value
    static = _ec2_text(params, "StaticRoutesOnly")
    if static:
        sent["Options.StaticRoutesOnly"] = _ec2_bool(static)
    return sent


def _ec2_label(operation):
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", " ", operation)
    return spaced[:1].upper() + spaced[1:]


def _ec2_op(operation, action_id=None, *, scalars=(), lists=(), filters=False, tags="",
            tag_specs=None, build=None, fields=None, required=(), destructive=False, cli=None):
    param_names = list(scalars) + [entry[0] if isinstance(entry, tuple) else entry for entry in lists]
    params = fields if fields is not None else [
        field(name, _ec2_label(name), name in required) for name in param_names
    ]
    if fields is None and filters:
        params = [*params, field("Filters", "Filters (JSON)", False, placeholder='[{"Name": "…", "Values": ["…"]}]')]
    entry = {
        "id": action_id or re.sub(r"(?<!^)(?=[A-Z])", "-", operation).lower(),
        "label": _ec2_label(operation),
        "cli": cli or "aws ec2 " + re.sub(r"(?<!^)(?=[A-Z])", "-", operation).lower(),
        "params": params,
        "run": _ec2_query(
            operation, scalars=scalars, lists=lists, filters=filters, tags=tags,
            tag_specs=tag_specs, build=build,
        ),
    }
    if destructive:
        entry["destructive"] = True
    return entry


def _ec2_operations():
    op = _ec2_op
    return [
        # Instances
        op("DescribeInstances", scalars=(), lists=[("InstanceIds", "InstanceId")], filters=True),
        op("RunInstances", build=_ec2_run_instances, tag_specs="instance", fields=[
            field("ImageId", "AMI", True, placeholder="ami-12345678"),
            field("InstanceType", "Instance type", False, default="t3.micro"),
            field("MinCount", "Min count", False, kind="number", default="1"),
            field("MaxCount", "Max count", False, kind="number", default="1"),
            field("KeyName", "Key pair name"),
            field("SubnetId", "Subnet ID"),
            field("SecurityGroupIds", "Security group IDs", False, placeholder="sg-…, sg-…"),
            field("IamInstanceProfileArn", "IAM instance profile ARN"),
            field("UserData", "User data", False, kind="textarea"),
            field("Tags", "Tags", False, placeholder="Name=web, env=dev"),
        ]),
        op("StartInstances", lists=[("InstanceIds", "InstanceId")]),
        op("StopInstances", lists=[("InstanceIds", "InstanceId")]),
        op("TerminateInstances", lists=[("InstanceIds", "InstanceId")], destructive=True),
        op("RebootInstances", lists=[("InstanceIds", "InstanceId")]),
        op("DescribeInstanceAttribute", scalars=("InstanceId", "Attribute"), required=("InstanceId", "Attribute"),
           fields=[field("InstanceId", "Instance ID", True), field("Attribute", "Attribute", True, default="instanceType")]),
        op("DescribeInstanceTypes", lists=[("InstanceTypes", "InstanceType")], filters=True),
        op("DescribeInstanceStatus", scalars=("IncludeAllInstances",), lists=[("InstanceIds", "InstanceId")], filters=True),
        op("DescribeInstanceCreditSpecifications", lists=[("InstanceIds", "InstanceId")], filters=True),
        op("ModifyInstanceMaintenanceOptions", scalars=("InstanceId", "AutoRecovery", "RebootMigration"),
           required=("InstanceId",)),
        op("DescribeSpotInstanceRequests", filters=True),
        op("DescribeCapacityReservations", filters=True),
        op("AssociateIamInstanceProfile", build=_ec2_profile_association,
           fields=[field("InstanceId", "Instance ID", True), field("IamInstanceProfileArn", "Instance profile ARN"),
                   field("IamInstanceProfileName", "Instance profile name")]),
        op("DescribeIamInstanceProfileAssociations", lists=[("AssociationIds", "AssociationId")], filters=True),
        op("DisassociateIamInstanceProfile", scalars=("AssociationId",), required=("AssociationId",)),
        op("ReplaceIamInstanceProfileAssociation", build=_ec2_profile_association,
           fields=[field("AssociationId", "Association ID", True), field("IamInstanceProfileArn", "Instance profile ARN"),
                   field("IamInstanceProfileName", "Instance profile name")]),
        # Images
        op("DescribeImages", lists=[("ImageIds", "ImageId"), ("Owners", "Owner"), ("ExecutableUsers", "ExecutableBy")],
           filters=True),
        op("RegisterImage", scalars=("Name", "Description", "Architecture", "ImageLocation", "RootDeviceName",
                                     "VirtualizationType", "EnaSupport"), required=("Name",), tag_specs="image"),
        op("DeregisterImage", scalars=("ImageId",), required=("ImageId",), destructive=True),
        op("ModifyImageAttribute", build=_ec2_image_attribute,
           fields=[field("ImageId", "Image ID", True), field("Attribute", "Attribute", False, default="launchPermission"),
                   field("OperationType", "Operation", False, default="add", placeholder="add or remove"),
                   field("Description", "Description"), field("ImdsSupport", "IMDS support"),
                   field("UserIds", "Account IDs", False, placeholder="111122223333, 444455556666"),
                   field("UserGroups", "Groups", False, placeholder="all")]),
        op("DescribeImageAttribute", scalars=("ImageId", "Attribute"), required=("ImageId", "Attribute")),
        op("ResetImageAttribute", scalars=("ImageId", "Attribute"), required=("ImageId", "Attribute")),
        # Security groups
        op("CreateSecurityGroup", scalars=("GroupName", "GroupDescription", "VpcId"),
           required=("GroupName",), tag_specs="security-group"),
        op("DeleteSecurityGroup", scalars=("GroupId", "GroupName"), destructive=True),
        op("DescribeSecurityGroups", lists=[("GroupIds", "GroupId"), ("GroupNames", "GroupName")], filters=True),
        op("AuthorizeSecurityGroupIngress", build=lambda p: _ec2_sg_rule(p),
           fields=[field("GroupId", "Security group ID", True), field("IpProtocol", "Protocol", False, default="tcp"),
                   field("FromPort", "From port"), field("ToPort", "To port"),
                   field("CidrIp", "CIDR"), field("CidrIpv6", "IPv6 CIDR"),
                   field("SourceSecurityGroupId", "Source security group"),
                   field("PrefixListId", "Prefix list"), field("Description", "Description")]),
        op("RevokeSecurityGroupIngress", build=lambda p: _ec2_sg_rule(p, revoke=True),
           fields=[field("GroupId", "Security group ID", True),
                   field("SecurityGroupRuleIds", "Rule IDs", False, placeholder="sgr-…, sgr-…"),
                   field("IpProtocol", "Protocol"), field("FromPort", "From port"), field("ToPort", "To port"),
                   field("CidrIp", "CIDR"), field("SourceSecurityGroupId", "Source security group")]),
        op("AuthorizeSecurityGroupEgress", build=lambda p: _ec2_sg_rule(p),
           fields=[field("GroupId", "Security group ID", True), field("IpProtocol", "Protocol", False, default="tcp"),
                   field("FromPort", "From port"), field("ToPort", "To port"),
                   field("CidrIp", "CIDR"), field("CidrIpv6", "IPv6 CIDR"),
                   field("PrefixListId", "Prefix list"), field("Description", "Description")]),
        op("RevokeSecurityGroupEgress", build=lambda p: _ec2_sg_rule(p, revoke=True),
           fields=[field("GroupId", "Security group ID", True),
                   field("SecurityGroupRuleIds", "Rule IDs", False, placeholder="sgr-…, sgr-…"),
                   field("IpProtocol", "Protocol"), field("FromPort", "From port"), field("ToPort", "To port"),
                   field("CidrIp", "CIDR")]),
        op("DescribeSecurityGroupRules", lists=[("SecurityGroupRuleIds", "SecurityGroupRuleId"),
                                                ("SecurityGroupIds", "SecurityGroupId")], filters=True),
        # Key pairs and placement groups
        op("CreateKeyPair", scalars=("KeyName", "KeyType"), required=("KeyName",), tag_specs="key-pair"),
        op("DeleteKeyPair", scalars=("KeyName",), required=("KeyName",), destructive=True),
        op("DescribeKeyPairs", scalars=("IncludePublicKey",), lists=[("KeyNames", "KeyName")], filters=True),
        op("ImportKeyPair", scalars=("KeyName", "PublicKeyMaterial"), required=("KeyName", "PublicKeyMaterial"),
           tag_specs="key-pair"),
        op("CreatePlacementGroup", scalars=("GroupName", "Strategy", "PartitionCount", "SpreadLevel"),
           required=("GroupName",), tag_specs="placement-group"),
        op("DeletePlacementGroup", scalars=("GroupName",), required=("GroupName",), destructive=True),
        op("DescribePlacementGroups", lists=[("GroupNames", "GroupName"), ("GroupIds", "GroupId")], filters=True),
        # VPC and subnets
        op("CreateVpc", scalars=("CidrBlock", "InstanceTenancy", "AmazonProvidedIpv6CidrBlock"),
           required=("CidrBlock",), tag_specs="vpc"),
        op("DeleteVpc", scalars=("VpcId",), required=("VpcId",), destructive=True),
        op("DescribeVpcs", lists=[("VpcIds", "VpcId")], filters=True),
        op("ModifyVpcAttribute", build=_ec2_vpc_attribute,
           fields=[field("VpcId", "VPC ID", True), field("EnableDnsSupport", "DNS support"),
                   field("EnableDnsHostnames", "DNS hostnames"),
                   field("EnableNetworkAddressUsageMetrics", "Network address usage metrics")]),
        op("DescribeVpcAttribute", scalars=("VpcId", "Attribute"), required=("VpcId", "Attribute")),
        op("AssociateVpcCidrBlock", scalars=("VpcId", "CidrBlock"), required=("VpcId", "CidrBlock")),
        op("DisassociateVpcCidrBlock", scalars=("AssociationId",), required=("AssociationId",)),
        op("CreateSubnet", scalars=("VpcId", "CidrBlock", "AvailabilityZone", "AvailabilityZoneId"),
           required=("VpcId", "CidrBlock"), tag_specs="subnet"),
        op("DeleteSubnet", scalars=("SubnetId",), required=("SubnetId",), destructive=True),
        op("DescribeSubnets", lists=[("SubnetIds", "SubnetId")], filters=True),
        op("ModifySubnetAttribute", build=_ec2_subnet_attribute,
           fields=[field("SubnetId", "Subnet ID", True), field("MapPublicIpOnLaunch", "Auto-assign public IPv4"),
                   field("EnableDns64", "DNS64"), field("PrivateDnsHostnameTypeOnLaunch", "Private DNS hostname type"),
                   field("EnableResourceNameDnsARecordOnLaunch", "DNS A record"),
                   field("EnableResourceNameDnsAAAARecordOnLaunch", "DNS AAAA record")]),
        # Gateways and route tables
        op("CreateInternetGateway", tag_specs="internet-gateway"),
        op("DeleteInternetGateway", scalars=("InternetGatewayId",), required=("InternetGatewayId",), destructive=True),
        op("DescribeInternetGateways", lists=[("InternetGatewayIds", "InternetGatewayId")], filters=True),
        op("AttachInternetGateway", scalars=("InternetGatewayId", "VpcId"), required=("InternetGatewayId", "VpcId")),
        op("DetachInternetGateway", scalars=("InternetGatewayId", "VpcId"), required=("InternetGatewayId", "VpcId")),
        op("CreateRouteTable", scalars=("VpcId",), required=("VpcId",), tag_specs="route-table"),
        op("DeleteRouteTable", scalars=("RouteTableId",), required=("RouteTableId",), destructive=True),
        op("DescribeRouteTables", lists=[("RouteTableIds", "RouteTableId")], filters=True),
        op("AssociateRouteTable", scalars=("RouteTableId", "SubnetId"), required=("RouteTableId", "SubnetId")),
        op("DisassociateRouteTable", scalars=("AssociationId",), required=("AssociationId",)),
        op("ReplaceRouteTableAssociation", scalars=("AssociationId", "RouteTableId"),
           required=("AssociationId", "RouteTableId")),
        op("CreateRoute", build=_ec2_route, fields=[
            field("RouteTableId", "Route table ID", True), field("DestinationCidrBlock", "Destination CIDR"),
            field("DestinationIpv6CidrBlock", "Destination IPv6 CIDR"),
            field("DestinationPrefixListId", "Destination prefix list"), field("GatewayId", "Internet gateway"),
            field("InstanceId", "Instance"), field("NatGatewayId", "NAT gateway"),
            field("TransitGatewayId", "Transit gateway"), field("VpcPeeringConnectionId", "Peering connection"),
            field("NetworkInterfaceId", "Network interface"), field("VpcEndpointId", "VPC endpoint")]),
        op("ReplaceRoute", build=_ec2_route, fields=[
            field("RouteTableId", "Route table ID", True), field("DestinationCidrBlock", "Destination CIDR"),
            field("DestinationIpv6CidrBlock", "Destination IPv6 CIDR"), field("GatewayId", "Internet gateway"),
            field("InstanceId", "Instance"), field("NatGatewayId", "NAT gateway"),
            field("TransitGatewayId", "Transit gateway"), field("VpcPeeringConnectionId", "Peering connection"),
            field("NetworkInterfaceId", "Network interface")]),
        op("DeleteRoute", build=_ec2_route, fields=[
            field("RouteTableId", "Route table ID", True), field("DestinationCidrBlock", "Destination CIDR"),
            field("DestinationIpv6CidrBlock", "Destination IPv6 CIDR")]),
        # Network interfaces
        op("CreateNetworkInterface", build=_ec2_create_eni, tag_specs="network-interface", fields=[
            field("SubnetId", "Subnet ID", True), field("Description", "Description"),
            field("SecurityGroupIds", "Security groups", False, placeholder="sg-…, sg-…"),
            field("PrivateIpAddress", "Private IPv4"), field("InterfaceType", "Interface type")]),
        op("DeleteNetworkInterface", scalars=("NetworkInterfaceId",), required=("NetworkInterfaceId",),
           destructive=True),
        op("DescribeNetworkInterfaces", lists=[("NetworkInterfaceIds", "NetworkInterfaceId")], filters=True),
        op("AttachNetworkInterface", scalars=("NetworkInterfaceId", "InstanceId", "DeviceIndex"),
           required=("NetworkInterfaceId", "InstanceId")),
        op("DetachNetworkInterface", scalars=("AttachmentId",), required=("AttachmentId",)),
        # VPC endpoints and prefix lists
        op("CreateVpcEndpoint", build=_ec2_vpc_endpoint, tag_specs="vpc-endpoint", fields=[
            field("VpcId", "VPC ID", True), field("ServiceName", "Service name", True),
            field("VpcEndpointType", "Endpoint type", False, default="Gateway"),
            field("RouteTableIds", "Route tables"), field("SubnetIds", "Subnets"),
            field("SecurityGroupIds", "Security groups"), field("PolicyDocument", "Policy", False, kind="textarea"),
            field("PrivateDnsEnabled", "Private DNS")]),
        op("DeleteVpcEndpoints", lists=[("VpcEndpointIds", "VpcEndpointId")], destructive=True),
        op("DescribeVpcEndpoints", lists=[("VpcEndpointIds", "VpcEndpointId")], filters=True),
        op("ModifyVpcEndpoint", build=_ec2_modify_vpc_endpoint, fields=[
            field("VpcEndpointId", "VPC endpoint ID", True), field("AddRouteTableIds", "Add route tables"),
            field("RemoveRouteTableIds", "Remove route tables"), field("AddSubnetIds", "Add subnets"),
            field("RemoveSubnetIds", "Remove subnets"), field("AddSecurityGroupIds", "Add security groups"),
            field("RemoveSecurityGroupIds", "Remove security groups"), field("ResetPolicy", "Reset policy"),
            field("PolicyDocument", "Policy", False, kind="textarea"), field("PrivateDnsEnabled", "Private DNS")]),
        op("DescribePrefixLists", lists=[("PrefixListIds", "PrefixListId")], filters=True),
        op("CreateManagedPrefixList", build=_ec2_prefix_list, tag_specs="prefix-list", fields=[
            field("PrefixListName", "Prefix list name", True), field("AddressFamily", "Address family", False,
                                                                     default="IPv4"),
            field("MaxEntries", "Max entries", False, kind="number"),
            field("Entries", "Entries", False, kind="textarea", placeholder="10.0.0.0/24|web")]),
        op("DescribeManagedPrefixLists", lists=[("PrefixListIds", "PrefixListId")], filters=True),
        op("GetManagedPrefixListEntries", scalars=("PrefixListId",), required=("PrefixListId",)),
        op("ModifyManagedPrefixList", build=_ec2_modify_prefix_list, fields=[
            field("PrefixListId", "Prefix list ID", True), field("PrefixListName", "Prefix list name"),
            field("MaxEntries", "Max entries", False, kind="number"), field("AddEntries", "Add entries"),
            field("RemoveEntries", "Remove entries")]),
        op("DeleteManagedPrefixList", scalars=("PrefixListId",), required=("PrefixListId",), destructive=True),
        op("DescribeAvailabilityZones", lists=[("ZoneNames", "ZoneName")], filters=True),
        # Elastic IPs and tags
        op("AllocateAddress", scalars=("Domain", "Address", "PublicIpv4Pool", "NetworkBorderGroup"),
           tag_specs="elastic-ip"),
        op("ReleaseAddress", scalars=("AllocationId",), required=("AllocationId",), destructive=True),
        op("AssociateAddress", scalars=("AllocationId", "InstanceId", "NetworkInterfaceId", "PrivateIpAddress"),
           required=("AllocationId",)),
        op("DisassociateAddress", scalars=("AssociationId",), required=("AssociationId",)),
        op("DescribeAddresses", lists=[("AllocationIds", "AllocationId"), ("PublicIps", "PublicIp")], filters=True),
        op("DescribeAddressesAttribute", lists=[("AllocationIds", "AllocationId")]),
        op("CreateTags", lists=[("ResourceIds", "ResourceId")], tags="Tag",
           fields=[field("ResourceIds", "Resource IDs", True, placeholder="i-…, vpc-…"),
                   field("Tags", "Tags", True, placeholder="env=dev")]),
        op("DeleteTags", lists=[("ResourceIds", "ResourceId")], tags="Tag", destructive=True,
           fields=[field("ResourceIds", "Resource IDs", True), field("Tags", "Tags", True)]),
        op("DescribeTags", filters=True),
        # NAT gateways, ACLs, flow logs, peering, DHCP, egress-only gateways
        op("CreateNatGateway", scalars=("SubnetId", "AllocationId", "ConnectivityType", "PrivateIpAddress"),
           required=("SubnetId",), tags="Tag", tag_specs="natgateway"),
        op("DescribeNatGateways", lists=[("NatGatewayIds", "NatGatewayId")], filters=True),
        op("DeleteNatGateway", scalars=("NatGatewayId",), required=("NatGatewayId",), destructive=True),
        op("CreateNetworkAcl", scalars=("VpcId",), required=("VpcId",), tags="Tag", tag_specs="network-acl"),
        op("DescribeNetworkAcls", lists=[("NetworkAclIds", "NetworkAclId")], filters=True),
        op("DeleteNetworkAcl", scalars=("NetworkAclId",), required=("NetworkAclId",), destructive=True),
        op("CreateNetworkAclEntry", build=_ec2_nacl_entry, fields=[
            field("NetworkAclId", "Network ACL ID", True), field("RuleNumber", "Rule number", True),
            field("Protocol", "Protocol", False, default="-1"), field("RuleAction", "Action", False, default="allow"),
            field("Egress", "Egress"), field("CidrBlock", "CIDR"), field("Ipv6CidrBlock", "IPv6 CIDR"),
            field("IcmpCode", "ICMP code"), field("IcmpType", "ICMP type"), field("PortFrom", "Port from"),
            field("PortTo", "Port to")]),
        op("DeleteNetworkAclEntry", scalars=("NetworkAclId", "RuleNumber", "Egress"),
           required=("NetworkAclId", "RuleNumber")),
        op("ReplaceNetworkAclEntry", build=_ec2_nacl_entry, fields=[
            field("NetworkAclId", "Network ACL ID", True), field("RuleNumber", "Rule number", True),
            field("Protocol", "Protocol", False, default="-1"), field("RuleAction", "Action", False, default="allow"),
            field("Egress", "Egress"), field("CidrBlock", "CIDR"), field("Ipv6CidrBlock", "IPv6 CIDR")]),
        op("ReplaceNetworkAclAssociation", scalars=("AssociationId", "NetworkAclId"),
           required=("AssociationId", "NetworkAclId")),
        op("CreateFlowLogs", build=_ec2_flow_logs, tag_specs="flow-log", fields=[
            field("ResourceIds", "Resource IDs", True, placeholder="vpc-…, eni-…, subnet-…"),
            field("ResourceType", "Resource type", True, default="VPC"), field("TrafficType", "Traffic type", True,
                                                                              default="ALL"),
            field("LogDestinationType", "Destination type", False, default="cloud-watch-logs"),
            field("LogDestination", "Log destination"), field("LogGroupName", "Log group")]),
        op("DescribeFlowLogs", lists=[("FlowLogIds", "FlowLogId")], filters=True),
        op("DeleteFlowLogs", lists=[("FlowLogIds", "FlowLogId")], destructive=True),
        op("CreateVpcPeeringConnection", scalars=("VpcId", "PeerVpcId", "PeerOwnerId", "PeerRegion"),
           required=("VpcId", "PeerVpcId"), tag_specs="vpc-peering-connection"),
        op("AcceptVpcPeeringConnection", scalars=("VpcPeeringConnectionId",), required=("VpcPeeringConnectionId",)),
        op("DescribeVpcPeeringConnections", lists=[("VpcPeeringConnectionIds", "VpcPeeringConnectionId")], filters=True),
        op("DeleteVpcPeeringConnection", scalars=("VpcPeeringConnectionId",), required=("VpcPeeringConnectionId",),
           destructive=True),
        op("CreateDhcpOptions", build=_ec2_dhcp_options, tags="Tag", tag_specs="dhcp-options", fields=[
            field("DomainName", "Domain name", placeholder="example.com"),
            field("DomainNameServers", "Domain name servers", placeholder="10.0.0.2, 10.0.0.3"),
            field("NtpServers", "NTP servers", placeholder="169.254.169.123"),
            field("NetBiosNameServers", "NetBIOS name servers", placeholder="10.0.0.4"),
            field("NetBiosNodeType", "NetBIOS node type", placeholder="2"),
            field("Ipv6AddressPreferredLeaseTime", "IPv6 address preferred lease time", placeholder="3600"),
            field("Tags", "Tags")]),
        op("AssociateDhcpOptions", scalars=("DhcpOptionsId", "VpcId"), required=("DhcpOptionsId", "VpcId")),
        op("DescribeDhcpOptions", lists=[("DhcpOptionsIds", "DhcpOptionsId")], filters=True),
        op("DeleteDhcpOptions", scalars=("DhcpOptionsId",), required=("DhcpOptionsId",), destructive=True),
        op("CreateEgressOnlyInternetGateway", scalars=("VpcId",), required=("VpcId",), tags="Tag",
           tag_specs="egress-only-internet-gateway"),
        op("DescribeEgressOnlyInternetGateways", lists=[
            ("EgressOnlyInternetGatewayIds", "EgressOnlyInternetGatewayId")], filters=True),
        op("DeleteEgressOnlyInternetGateway", scalars=("EgressOnlyInternetGatewayId",),
           required=("EgressOnlyInternetGatewayId",), destructive=True),
        # VPN and customer gateways
        op("CreateVpnGateway", scalars=("Type", "AvailabilityZone", "AmazonSideAsn"), tags="Tag",
           tag_specs="vpn-gateway"),
        op("DescribeVpnGateways", lists=[("VpnGatewayIds", "VpnGatewayId")], filters=True),
        op("AttachVpnGateway", scalars=("VpnGatewayId", "VpcId"), required=("VpnGatewayId", "VpcId")),
        op("DetachVpnGateway", scalars=("VpnGatewayId", "VpcId"), required=("VpnGatewayId", "VpcId")),
        op("DeleteVpnGateway", scalars=("VpnGatewayId",), required=("VpnGatewayId",), destructive=True),
        op("EnableVgwRoutePropagation", scalars=("GatewayId", "RouteTableId"), required=("GatewayId", "RouteTableId")),
        op("DisableVgwRoutePropagation", scalars=("GatewayId", "RouteTableId"),
           required=("GatewayId", "RouteTableId")),
        op("CreateCustomerGateway", scalars=("Type", "BgpAsn", "IpAddress", "PublicIp", "DeviceName",
                                            "CertificateArn", "BgpAsnExtended"), required=("Type",), tags="Tag",
           tag_specs="customer-gateway"),
        op("DescribeCustomerGateways", lists=[("CustomerGatewayIds", "CustomerGatewayId")], filters=True),
        op("DeleteCustomerGateway", scalars=("CustomerGatewayId",), required=("CustomerGatewayId",),
           destructive=True),
        op("CreateVpnConnection", build=_ec2_vpn_connection, tags="Tag", fields=[
            field("CustomerGatewayId", "Customer gateway ID", True),
            field("VpnGatewayId", "Virtual private gateway ID"),
            field("TransitGatewayId", "Transit gateway ID"),
            field("Type", "Type", False, default="ipsec.1"),
            field("StaticRoutesOnly", "Static routes only", False, placeholder="true or false"),
            field("Tags", "Tags")]),
        op("DescribeVpnConnections", lists=[("VpnConnectionIds", "VpnConnectionId")], filters=True),
        op("DeleteVpnConnection", scalars=("VpnConnectionId",), required=("VpnConnectionId",),
           destructive=True),
        op("CreateVpnConnectionRoute", scalars=("VpnConnectionId", "DestinationCidrBlock"),
           required=("VpnConnectionId", "DestinationCidrBlock")),
        op("DeleteVpnConnectionRoute", scalars=("VpnConnectionId", "DestinationCidrBlock"),
           required=("VpnConnectionId", "DestinationCidrBlock")),
        # Launch templates and fleets
        op("CreateLaunchTemplate", build=_ec2_launch_template, tag_specs="launch-template", fields=[
            field("LaunchTemplateName", "Launch template name", True), field("VersionDescription", "Version description"),
            field("ImageId", "AMI", True), field("InstanceType", "Instance type"),
            field("KeyName", "Key pair"), field("SecurityGroupIds", "Security groups"),
            field("UserData", "User data", False, kind="textarea"), field("Tags", "Tags")]),
        op("CreateLaunchTemplateVersion", build=_ec2_launch_template, fields=[
            field("LaunchTemplateId", "Launch template ID"), field("LaunchTemplateName", "Launch template name"),
            field("SourceVersion", "Source version"), field("VersionDescription", "Version description"),
            field("ImageId", "AMI"), field("InstanceType", "Instance type"), field("KeyName", "Key pair"),
            field("SecurityGroupIds", "Security groups")]),
        op("DescribeLaunchTemplates", lists=[("LaunchTemplateIds", "LaunchTemplateId"),
                                             ("LaunchTemplateNames", "LaunchTemplateName")], filters=True),
        op("DescribeLaunchTemplateVersions", scalars=("LaunchTemplateId", "LaunchTemplateName"),
           lists=[("Versions", "LaunchTemplateVersion")], filters=True),
        op("ModifyLaunchTemplate", scalars=("LaunchTemplateId", "LaunchTemplateName", "SetDefaultVersion")),
        op("DeleteLaunchTemplate", scalars=("LaunchTemplateId", "LaunchTemplateName"), destructive=True),
        op("CreateFleet", build=_ec2_create_fleet, fields=[
            field("Type", "Fleet type", False, default="instant", placeholder="instant, maintain or request"),
            field("TotalTargetCapacity", "Total target capacity", False, default="1"),
            field("DefaultTargetCapacityType", "Default target capacity type", False, default="on-demand"),
            field("OnDemandTargetCapacity", "On-demand target capacity"),
            field("SpotTargetCapacity", "Spot target capacity"),
            field("LaunchTemplateId", "Launch template ID"), field("LaunchTemplateName", "Launch template name"),
            field("LaunchTemplateVersion", "Launch template version", False, default="$Default")]),
        op("DescribeFleets", lists=[("FleetIds", "FleetId")], filters=True),
        # Verified Access
        op("CreateVerifiedAccessInstance", scalars=("Description", "FIPSEnabled"),
           tag_specs="verified-access-instance"),
        op("DescribeVerifiedAccessInstances", lists=[("VerifiedAccessInstanceIds", "VerifiedAccessInstanceId")],
           filters=True),
        op("ModifyVerifiedAccessInstance", scalars=("VerifiedAccessInstanceId", "Description"),
           required=("VerifiedAccessInstanceId",)),
        op("DeleteVerifiedAccessInstance", scalars=("VerifiedAccessInstanceId",),
           required=("VerifiedAccessInstanceId",), destructive=True),
        op("CreateVerifiedAccessTrustProvider", build=_ec2_va_trust_provider,
           tag_specs="verified-access-trust-provider", fields=[
            field("TrustProviderType", "Trust provider type", True, placeholder="user or device"),
            field("UserTrustProviderType", "User trust provider type", False, placeholder="oidc"),
            field("DeviceTrustProviderType", "Device trust provider type", False, placeholder="jumpcloud"),
            field("PolicyReferenceName", "Policy reference name", True),
            field("Description", "Description"), field("Issuer", "OIDC issuer"),
            field("AuthorizationEndpoint", "Authorization endpoint"), field("TokenEndpoint", "Token endpoint"),
            field("UserInfoEndpoint", "User info endpoint"), field("ClientId", "Client ID"),
            field("ClientSecret", "Client secret"), field("Scope", "Scope", False, default="openid"),
            field("TenantId", "Device tenant ID"), field("PublicSigningKeyUrl", "Public signing key URL")]),
        op("DescribeVerifiedAccessTrustProviders", lists=[
            ("VerifiedAccessTrustProviderIds", "VerifiedAccessTrustProviderId")], filters=True),
        op("ModifyVerifiedAccessTrustProvider", scalars=("VerifiedAccessTrustProviderId", "Description"),
           required=("VerifiedAccessTrustProviderId",)),
        op("DeleteVerifiedAccessTrustProvider", scalars=("VerifiedAccessTrustProviderId",),
           required=("VerifiedAccessTrustProviderId",), destructive=True),
        op("AttachVerifiedAccessTrustProvider", scalars=("VerifiedAccessInstanceId", "VerifiedAccessTrustProviderId"),
           required=("VerifiedAccessInstanceId", "VerifiedAccessTrustProviderId")),
        op("DetachVerifiedAccessTrustProvider", scalars=("VerifiedAccessInstanceId", "VerifiedAccessTrustProviderId"),
           required=("VerifiedAccessInstanceId", "VerifiedAccessTrustProviderId")),
        op("ModifyVerifiedAccessInstanceLoggingConfiguration", build=_ec2_va_logging, fields=[
            field("VerifiedAccessInstanceId", "Verified Access instance ID", True),
            field("LogVersion", "Log version"), field("IncludeTrustContext", "Include trust context"),
            field("S3Enabled", "S3 enabled"), field("S3BucketName", "S3 bucket name"),
            field("S3Prefix", "S3 prefix"), field("S3BucketOwner", "S3 bucket owner"),
            field("CloudWatchEnabled", "CloudWatch Logs enabled"), field("CloudWatchLogGroup", "Log group"),
            field("FirehoseEnabled", "Firehose enabled"), field("FirehoseDeliveryStream", "Delivery stream")]),
        op("DescribeVerifiedAccessInstanceLoggingConfigurations", lists=[
            ("VerifiedAccessInstanceIds", "VerifiedAccessInstanceId")], filters=True),
        op("CreateVerifiedAccessGroup", scalars=("VerifiedAccessInstanceId", "Description", "PolicyDocument"),
           required=("VerifiedAccessInstanceId",), tag_specs="verified-access-group"),
        op("DescribeVerifiedAccessGroups", lists=[("VerifiedAccessGroupIds", "VerifiedAccessGroupId")], filters=True),
        op("ModifyVerifiedAccessGroup", scalars=("VerifiedAccessGroupId", "VerifiedAccessInstanceId", "Description"),
           required=("VerifiedAccessGroupId",)),
        op("DeleteVerifiedAccessGroup", scalars=("VerifiedAccessGroupId",), required=("VerifiedAccessGroupId",),
           destructive=True),
        op("GetVerifiedAccessGroupPolicy", scalars=("VerifiedAccessGroupId",), required=("VerifiedAccessGroupId",)),
        op("ModifyVerifiedAccessGroupPolicy", scalars=("VerifiedAccessGroupId", "PolicyEnabled", "PolicyDocument"),
           required=("VerifiedAccessGroupId",)),
        op("CreateVerifiedAccessEndpoint", build=_ec2_va_endpoint, tag_specs="verified-access-endpoint", fields=[
            field("VerifiedAccessGroupId", "Verified Access group ID", True), field("EndpointType", "Endpoint type", True),
            field("AttachmentType", "Attachment type", True, default="vpc"),
            field("DomainCertificateArn", "Domain certificate ARN", True),
            field("ApplicationDomain", "Application domain", True),
            field("EndpointDomainPrefix", "Endpoint domain prefix", True),
            field("NetworkInterfaceId", "Network interface", True),
            field("NetworkInterfaceProtocol", "Protocol", False, default="http"),
            field("NetworkInterfacePort", "Port"), field("SecurityGroupIds", "Security groups", True),
            field("Description", "Description"), field("PolicyDocument", "Policy", False, kind="textarea")]),
        op("DescribeVerifiedAccessEndpoints", lists=[("VerifiedAccessEndpointIds", "VerifiedAccessEndpointId")],
           filters=True),
        op("ModifyVerifiedAccessEndpoint", build=_ec2_va_endpoint, fields=[
            field("VerifiedAccessEndpointId", "Verified Access endpoint ID", True),
            field("VerifiedAccessGroupId", "Verified Access group ID"), field("Description", "Description"),
            field("NetworkInterfaceProtocol", "Protocol"), field("NetworkInterfacePort", "Port")]),
        op("DeleteVerifiedAccessEndpoint", scalars=("VerifiedAccessEndpointId",),
           required=("VerifiedAccessEndpointId",), destructive=True),
        op("GetVerifiedAccessEndpointPolicy", scalars=("VerifiedAccessEndpointId",),
           required=("VerifiedAccessEndpointId",)),
        op("ModifyVerifiedAccessEndpointPolicy", build=lambda p: {
            "VerifiedAccessEndpointId": _ec2_text(p, "VerifiedAccessEndpointId"),
            "PolicyEnabled": _ec2_bool(p.get("PolicyEnabled")) if _ec2_text(p, "PolicyEnabled") else "",
            "PolicyDocument": _ec2_text(p, "PolicyDocument"),
        }, fields=[field("VerifiedAccessEndpointId", "Verified Access endpoint ID", True),
                   field("PolicyEnabled", "Policy enabled"), field("PolicyDocument", "Policy", False, kind="textarea")]),
        # Transit gateways
        op("CreateTransitGateway", build=_ec2_tgw, tag_specs="transit-gateway"),
        op("DescribeTransitGateways", lists=[("TransitGatewayIds", "TransitGatewayIds")], filters=True),
        op("ModifyTransitGateway", build=_ec2_tgw, fields=[
            field("TransitGatewayId", "Transit gateway ID", True), field("Description", "Description"),
            field("AmazonSideAsn", "Amazon side ASN"), field("DnsSupport", "DNS support"),
            field("DefaultRouteTableAssociation", "Default route table association"),
            field("DefaultRouteTablePropagation", "Default route table propagation")]),
        op("DeleteTransitGateway", scalars=("TransitGatewayId",), required=("TransitGatewayId",), destructive=True),
        op("CreateTransitGatewayRouteTable", scalars=("TransitGatewayId",), required=("TransitGatewayId",),
           tag_specs="transit-gateway-route-table"),
        op("DescribeTransitGatewayRouteTables", lists=[
            ("TransitGatewayRouteTableIds", "TransitGatewayRouteTableIds")], filters=True),
        op("DeleteTransitGatewayRouteTable", scalars=("TransitGatewayRouteTableId",),
           required=("TransitGatewayRouteTableId",), destructive=True),
        op("CreateTransitGatewayVpcAttachment", build=_ec2_tgw_attachment,
           fields=[field("TransitGatewayId", "Transit gateway ID", True), field("VpcId", "VPC ID", True),
                   field("SubnetIds", "Subnets", True)]),
        op("DescribeTransitGatewayVpcAttachments", lists=[
            ("TransitGatewayAttachmentIds", "TransitGatewayAttachmentIds")], filters=True),
        op("ModifyTransitGatewayVpcAttachment", build=_ec2_tgw_attachment, fields=[
            field("TransitGatewayAttachmentId", "Attachment ID", True), field("AddSubnetIds", "Add subnets"),
            field("RemoveSubnetIds", "Remove subnets")]),
        op("DeleteTransitGatewayVpcAttachment", scalars=("TransitGatewayAttachmentId",),
           required=("TransitGatewayAttachmentId",), destructive=True),
        op("DescribeTransitGatewayAttachments", lists=[
            ("TransitGatewayAttachmentIds", "TransitGatewayAttachmentIds")], filters=True),
        op("AssociateTransitGatewayRouteTable", scalars=("TransitGatewayRouteTableId", "TransitGatewayAttachmentId"),
           required=("TransitGatewayRouteTableId", "TransitGatewayAttachmentId")),
        op("DisassociateTransitGatewayRouteTable", scalars=("TransitGatewayRouteTableId", "TransitGatewayAttachmentId"),
           required=("TransitGatewayRouteTableId", "TransitGatewayAttachmentId")),
        op("EnableTransitGatewayRouteTablePropagation", scalars=("TransitGatewayRouteTableId",
                                                                 "TransitGatewayAttachmentId"),
           required=("TransitGatewayRouteTableId", "TransitGatewayAttachmentId")),
        op("DisableTransitGatewayRouteTablePropagation", scalars=("TransitGatewayRouteTableId",
                                                                  "TransitGatewayAttachmentId"),
           required=("TransitGatewayRouteTableId", "TransitGatewayAttachmentId")),
        op("GetTransitGatewayRouteTableAssociations", scalars=("TransitGatewayRouteTableId",),
           required=("TransitGatewayRouteTableId",)),
        op("GetTransitGatewayRouteTablePropagations", scalars=("TransitGatewayRouteTableId",),
           required=("TransitGatewayRouteTableId",)),
        op("CreateTransitGatewayRoute", scalars=("TransitGatewayRouteTableId", "DestinationCidrBlock",
                                                 "TransitGatewayAttachmentId", "Blackhole"),
           required=("TransitGatewayRouteTableId", "DestinationCidrBlock")),
        op("DeleteTransitGatewayRoute", scalars=("TransitGatewayRouteTableId", "DestinationCidrBlock"),
           required=("TransitGatewayRouteTableId", "DestinationCidrBlock")),
        op("SearchTransitGatewayRoutes", scalars=("TransitGatewayRouteTableId", "MaxResults"), filters=True),
    ]


# --- CloudFormation: the Query protocol (Action=…&Version=2010-05-15) ---------------------

CFN_VERSION = "2010-05-15"


def _cfn(action, names=(), build=None, ok=(200,)):
    def run(params, account, region, call, s3):
        sent = build(params) if build else {
            name: params[name] for name in names if str(params.get(name, "")).strip()
        }
        status, body = call(
            account, region, "cloudformation", action=action, params=sent, version=CFN_VERSION
        )
        return status in ok, status, body

    return run


def _cfn_lines(text):
    """`key=value` lines from one textarea; a line with no `=` is ignored."""
    for line in str(text or "").splitlines():
        key, sep, value = line.partition("=")
        if sep and key.strip():
            yield key.strip(), value.strip()


def _cfn_parameters(text):
    sent = {}
    for index, (key, value) in enumerate(_cfn_lines(text), 1):
        sent[f"Parameters.member.{index}.ParameterKey"] = key
        sent[f"Parameters.member.{index}.ParameterValue"] = value
    return sent


def _cfn_tag_members(text):
    sent = {}
    for index, (key, value) in enumerate(_cfn_lines(text), 1):
        sent[f"Tags.member.{index}.Key"] = key
        sent[f"Tags.member.{index}.Value"] = value
    return sent


def _cfn_strings(name, values):
    """A comma-separated textarea as a numbered Query list."""
    return {f"{name}.member.{index}": item for index, item in enumerate(_ec_csv(values), 1)}


def _cfn_bool(sent, params, *names):
    for name in names:
        value = str(params.get(name, "")).strip().lower()
        if value in ("true", "false"):
            sent[name] = value
    return sent


def _cfn_template(params):
    """The template fields every stack operation takes, whichever way the caller sent it."""
    sent = {}
    if str(params.get("TemplateBody") or "").strip():
        sent["TemplateBody"] = params["TemplateBody"]
    if str(params.get("TemplateURL") or "").strip():
        sent["TemplateURL"] = str(params["TemplateURL"]).strip()
    return sent


def _cfn_create_stack(params):
    sent = {"StackName": str(params.get("StackName") or "").strip()}
    sent.update(_cfn_template(params))
    sent.update(_cfn_parameters(params.get("Parameters")))
    sent.update(_cfn_tag_members(params.get("Tags")))
    sent.update(_cfn_strings("Capabilities", params.get("Capabilities")))
    _cfn_bool(sent, params, "DisableRollback", "EnableTerminationProtection")
    on_failure = str(params.get("OnFailure") or "").strip()
    if on_failure:
        sent["OnFailure"] = on_failure
    return sent


def _cfn_update_stack(params):
    sent = {"StackName": str(params.get("StackName") or "").strip()}
    sent.update(_cfn_template(params))
    _cfn_bool(sent, params, "UsePreviousTemplate", "DisableRollback")
    sent.update(_cfn_parameters(params.get("Parameters")))
    sent.update(_cfn_tag_members(params.get("Tags")))
    if "Tags" in params and not any(key.startswith("Tags.member.") for key in sent):
        sent["Tags"] = ""  # an empty Tags list removes every tag the stack carries
    sent.update(_cfn_strings("Capabilities", params.get("Capabilities")))
    return sent


def _cfn_delete_stack(params):
    sent = {"StackName": str(params.get("StackName") or "").strip()}
    sent.update(_cfn_strings("RetainResources", params.get("RetainResources")))
    role = str(params.get("RoleARN") or "").strip()
    if role:
        sent["RoleARN"] = role
    return sent


def _cfn_list_stacks(params):
    sent = _cfn_strings("StackStatusFilter", params.get("StackStatusFilter"))
    token = str(params.get("NextToken") or "").strip()
    if token:
        sent["NextToken"] = token
    return sent


def _cfn_create_change_set(params):
    sent = {
        "StackName": str(params.get("StackName") or "").strip(),
        "ChangeSetName": str(params.get("ChangeSetName") or "").strip(),
    }
    sent.update(_cfn_template(params))
    for name in ("ChangeSetType", "Description", "OnStackFailure"):
        value = str(params.get(name) or "").strip()
        if value:
            sent[name] = value
    sent.setdefault("ChangeSetType", "UPDATE")
    _cfn_bool(sent, params, "UsePreviousTemplate")
    sent.update(_cfn_parameters(params.get("Parameters")))
    sent.update(_cfn_tag_members(params.get("Tags")))
    sent.update(_cfn_strings("Capabilities", params.get("Capabilities")))
    return sent


def _cfn_detect_stack_drift(params):
    sent = {"StackName": str(params.get("StackName") or "").strip()}
    sent.update(_cfn_strings("LogicalResourceIds", params.get("LogicalResourceIds")))
    return sent


def _cfn_describe_resource_drifts(params):
    sent = {"StackName": str(params.get("StackName") or "").strip()}
    sent.update(
        _cfn_strings("StackResourceDriftStatusFilters", params.get("StackResourceDriftStatusFilters"))
    )
    for name in ("MaxResults", "NextToken"):
        value = str(params.get(name) or "").strip()
        if value:
            sent[name] = value
    return sent


def _cfn_stack_set_instances(params):
    sent = {"StackSetName": str(params.get("StackSetName") or "").strip()}
    for name in ("StackInstanceAccount", "StackInstanceRegion", "MaxResults", "NextToken"):
        value = str(params.get(name) or "").strip()
        if value:
            sent[name] = value
    return sent


# --- Organizations console builders: JSON 1.1 under the AWSOrganizationsV20161128 target. ---

ORG_TARGET = "AWSOrganizationsV20161128."


def _org_tags(value):
    """Organizations tags as `[{"Key": …, "Value": …}]` from form text or a list."""
    return [{"Key": key, "Value": val} for key, val in _kms_pairs(value)]


def _org_page(params, *required):
    """A paged Organizations read: the required identifiers, MaxResults and NextToken."""
    body = {}
    for name in required:
        body[name] = str(params[name]).strip()
    limit = _kms_int(params.get("MaxResults"), "MaxResults")
    if limit is not None:
        body["MaxResults"] = limit
    token = str(params.get("NextToken") or "").strip()
    if token:
        body["NextToken"] = token
    return body


def _org_pair(first, second):
    return lambda params: {
        first: str(params[first]).strip(),
        second: str(params[second]).strip(),
    }


def _org_triple(first, second, third):
    return lambda params: {
        first: str(params[first]).strip(),
        second: str(params[second]).strip(),
        third: str(params[third]).strip(),
    }


def _org_create_account(params):
    body = {
        "Email": str(params["Email"]).strip(),
        "AccountName": str(params["AccountName"]).strip(),
    }
    role = str(params.get("RoleName") or "").strip()
    if role:
        body["RoleName"] = role
    tags = _org_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    return body


def _org_create_unit(params):
    body = {
        "ParentId": str(params["ParentId"]).strip(),
        "Name": str(params["Name"]).strip(),
    }
    tags = _org_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    return body


def _org_create_policy(params):
    body = {
        "Content": str(params["Content"]).strip(),
        "Description": str(params.get("Description") or "").strip(),
        "Name": str(params["Name"]).strip(),
        "Type": str(params["Type"]).strip(),
    }
    tags = _org_tags(params.get("Tags"))
    if tags:
        body["Tags"] = tags
    return body


def _org_update_policy(params):
    body = {"PolicyId": str(params["PolicyId"]).strip()}
    for name in ("Name", "Description", "Content"):
        value = str(params.get(name) or "").strip()
        if value:
            body[name] = value
    return body


def _org_tag_resource(params):
    tags = _org_tags(params.get("Tags"))
    if not tags:
        raise ValueError("at least one tag is required")
    return {"ResourceId": str(params["ResourceId"]).strip(), "Tags": tags}


def _org_untag_resource(params):
    keys = _kms_list(params.get("TagKeys") or params.get("Tags"))
    if not keys:
        raise ValueError("at least one tag key is required")
    return {"ResourceId": str(params["ResourceId"]).strip(), "TagKeys": keys}


def _org(action, build=None, names=()):
    """One Organizations JSON 1.1 call under the `AWSOrganizationsV20161128` target prefix."""
    return _json("organizations", ORG_TARGET + action, names=names, build=build)


CATALOGUE: dict[str, dict] = {
    "account": {
        "description": "The account the console is signed in to.",
        "operations": [
            {
                "id": "get-account-information",
                "label": "Account information",
                "cli": "aws account get-account-information",
                "run": _rest_json("account", "/getAccountInformation"),
            },
            {
                "id": "get-contact-information",
                "label": "Contact information",
                "cli": "aws account get-contact-information",
                "run": _rest_json("account", "/getContactInformation"),
            },
            {
                "id": "list-regions",
                "label": "List regions",
                "cli": "aws account list-regions",
                "run": _rest_json("account", "/listRegions"),
            },
            {
                "id": "get-region-opt-status",
                "label": "Region opt-in status",
                "cli": "aws account get-region-opt-status --region-name <region>",
                "params": [field("RegionName", "Region", True)],
                "run": _rest_json("account", "/getRegionOptStatus", names=("RegionName",)),
            },
        ],
    },
    "organizations": {
        "description": "The organization, its accounts and organizational units, and the policies attached to them.",
        "operations": [
            {
                "id": "describe-organization",
                "label": "Describe organization",
                "cli": "aws organizations describe-organization",
                "run": _org("DescribeOrganization"),
            },
            {
                "id": "list-roots",
                "label": "List roots",
                "cli": "aws organizations list-roots",
                "params": [
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org("ListRoots", build=_org_page),
            },
            {
                "id": "list-accounts",
                "label": "List accounts",
                "cli": "aws organizations list-accounts",
                "params": [
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org("ListAccounts", build=_org_page),
            },
            {
                "id": "list-accounts-for-parent",
                "label": "List accounts for parent",
                "cli": "aws organizations list-accounts-for-parent --parent-id <id>",
                "params": [
                    field("ParentId", "Parent ID", True, placeholder="r-xxxx or ou-xxxx"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org("ListAccountsForParent", build=lambda p: _org_page(p, "ParentId")),
            },
            {
                "id": "describe-account",
                "label": "Describe account",
                "cli": "aws organizations describe-account --account-id <id>",
                "params": [field("AccountId", "Account ID", True, placeholder="111122223333")],
                "run": _org("DescribeAccount", names=("AccountId",)),
            },
            {
                "id": "create-account",
                "label": "Create account",
                "cli": "aws organizations create-account --email <email> --account-name <name>",
                "params": [
                    field("Email", "Email address of the account's owner", True, placeholder="owner@example.com"),
                    field("AccountName", "Account name", True, placeholder="Workloads"),
                    field("RoleName", "IAM role name", False, default="OrganizationAccountAccessRole"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                ],
                "run": _org("CreateAccount", build=_org_create_account),
            },
            {
                "id": "describe-create-account-status",
                "label": "Describe create account status",
                "cli": "aws organizations describe-create-account-status --create-account-request-id <id>",
                "params": [
                    field("CreateAccountRequestId", "Create account request ID", True, placeholder="car-…"),
                ],
                "run": _org("DescribeCreateAccountStatus", names=("CreateAccountRequestId",)),
            },
            {
                "id": "move-account",
                "label": "Move account",
                "cli": "aws organizations move-account --account-id <id> --source-parent-id <id> --destination-parent-id <id>",
                "params": [
                    field("AccountId", "Account ID", True),
                    field("SourceParentId", "Source parent ID", True),
                    field("DestinationParentId", "Destination parent ID", True),
                ],
                "run": _org(
                    "MoveAccount",
                    build=_org_triple("AccountId", "SourceParentId", "DestinationParentId"),
                ),
            },
            {
                "id": "close-account",
                "label": "Close account",
                "cli": "aws organizations close-account --account-id <id>",
                "destructive": True,
                "params": [field("AccountId", "Account ID", True)],
                "run": _org("CloseAccount", names=("AccountId",)),
            },
            {
                "id": "create-organizational-unit",
                "label": "Create organizational unit",
                "cli": "aws organizations create-organizational-unit --parent-id <id> --name <name>",
                "params": [
                    field("ParentId", "Parent ID", True, placeholder="r-xxxx or ou-xxxx"),
                    field("Name", "Organizational unit name", True, placeholder="Workloads"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                ],
                "run": _org("CreateOrganizationalUnit", build=_org_create_unit),
            },
            {
                "id": "describe-organizational-unit",
                "label": "Describe organizational unit",
                "cli": "aws organizations describe-organizational-unit --organizational-unit-id <id>",
                "params": [
                    field("OrganizationalUnitId", "Organizational unit ID", True, placeholder="ou-xxxx"),
                ],
                "run": _org("DescribeOrganizationalUnit", names=("OrganizationalUnitId",)),
            },
            {
                "id": "delete-organizational-unit",
                "label": "Delete organizational unit",
                "cli": "aws organizations delete-organizational-unit --organizational-unit-id <id>",
                "destructive": True,
                "params": [
                    field("OrganizationalUnitId", "Organizational unit ID", True, placeholder="ou-xxxx"),
                ],
                "run": _org("DeleteOrganizationalUnit", names=("OrganizationalUnitId",)),
            },
            {
                "id": "list-organizational-units-for-parent",
                "label": "List organizational units for parent",
                "cli": "aws organizations list-organizational-units-for-parent --parent-id <id>",
                "params": [
                    field("ParentId", "Parent ID", True, placeholder="r-xxxx or ou-xxxx"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org(
                    "ListOrganizationalUnitsForParent", build=lambda p: _org_page(p, "ParentId")
                ),
            },
            {
                "id": "list-parents",
                "label": "List parents",
                "cli": "aws organizations list-parents --child-id <id>",
                "params": [
                    field("ChildId", "Child ID", True, placeholder="ou-xxxx or an account ID"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org("ListParents", build=lambda p: _org_page(p, "ChildId")),
            },
            {
                "id": "create-policy",
                "label": "Create policy",
                "cli": "aws organizations create-policy --content file://policy.json --description <text> --name <name> --type SERVICE_CONTROL_POLICY",
                "params": [
                    field("Name", "Policy name", True, placeholder="Deny S3"),
                    field("Description", "Policy description", False, placeholder="Denies S3 in member accounts"),
                    field("Type", "Policy type", True, default="SERVICE_CONTROL_POLICY", placeholder="SERVICE_CONTROL_POLICY, RESOURCE_CONTROL_POLICY or TAG_POLICY"),
                    field("Content", "Policy content (JSON)", True, kind="textarea"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                ],
                "run": _org("CreatePolicy", build=_org_create_policy),
            },
            {
                "id": "describe-policy",
                "label": "Describe policy",
                "cli": "aws organizations describe-policy --policy-id <id>",
                "params": [field("PolicyId", "Policy ID", True, placeholder="p-xxxx")],
                "run": _org("DescribePolicy", names=("PolicyId",)),
            },
            {
                "id": "update-policy",
                "label": "Update policy",
                "cli": "aws organizations update-policy --policy-id <id> --content file://policy.json",
                "params": [
                    field("PolicyId", "Policy ID", True, placeholder="p-xxxx"),
                    field("Name", "Policy name"),
                    field("Description", "Policy description"),
                    field("Content", "Policy content (JSON)", False, kind="textarea"),
                ],
                "run": _org("UpdatePolicy", build=_org_update_policy),
            },
            {
                "id": "delete-policy",
                "label": "Delete policy",
                "cli": "aws organizations delete-policy --policy-id <id>",
                "destructive": True,
                "params": [field("PolicyId", "Policy ID", True, placeholder="p-xxxx")],
                "run": _org("DeletePolicy", names=("PolicyId",)),
            },
            {
                "id": "list-policies",
                "label": "List policies",
                "cli": "aws organizations list-policies --filter SERVICE_CONTROL_POLICY",
                "params": [
                    field("Filter", "Policy type filter", True, default="SERVICE_CONTROL_POLICY", placeholder="SERVICE_CONTROL_POLICY or TAG_POLICY"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org("ListPolicies", build=lambda p: _org_page(p, "Filter")),
            },
            {
                "id": "attach-policy",
                "label": "Attach policy",
                "cli": "aws organizations attach-policy --policy-id <id> --target-id <id>",
                "params": [
                    field("PolicyId", "Policy ID", True, placeholder="p-xxxx"),
                    field("TargetId", "Target ID", True, placeholder="r-xxxx, ou-xxxx or an account ID"),
                ],
                "run": _org("AttachPolicy", build=_org_pair("PolicyId", "TargetId")),
            },
            {
                "id": "detach-policy",
                "label": "Detach policy",
                "cli": "aws organizations detach-policy --policy-id <id> --target-id <id>",
                "params": [
                    field("PolicyId", "Policy ID", True, placeholder="p-xxxx"),
                    field("TargetId", "Target ID", True, placeholder="r-xxxx, ou-xxxx or an account ID"),
                ],
                "run": _org("DetachPolicy", build=_org_pair("PolicyId", "TargetId")),
            },
            {
                "id": "list-policies-for-target",
                "label": "List policies for target",
                "cli": "aws organizations list-policies-for-target --target-id <id> --filter SERVICE_CONTROL_POLICY",
                "params": [
                    field("TargetId", "Target ID", True, placeholder="r-xxxx, ou-xxxx or an account ID"),
                    field("Filter", "Policy type filter", True, default="SERVICE_CONTROL_POLICY"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org(
                    "ListPoliciesForTarget", build=lambda p: _org_page(p, "TargetId", "Filter")
                ),
            },
            {
                "id": "list-targets-for-policy",
                "label": "List targets for policy",
                "cli": "aws organizations list-targets-for-policy --policy-id <id>",
                "params": [
                    field("PolicyId", "Policy ID", True, placeholder="p-xxxx"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _org("ListTargetsForPolicy", build=lambda p: _org_page(p, "PolicyId")),
            },
            {
                "id": "enable-policy-type",
                "label": "Enable policy type",
                "cli": "aws organizations enable-policy-type --root-id <id> --policy-type TAG_POLICY",
                "params": [
                    field("RootId", "Root ID", True, placeholder="r-xxxx"),
                    field("PolicyType", "Policy type", True, default="SERVICE_CONTROL_POLICY"),
                ],
                "run": _org("EnablePolicyType", build=_org_pair("RootId", "PolicyType")),
            },
            {
                "id": "disable-policy-type",
                "label": "Disable policy type",
                "cli": "aws organizations disable-policy-type --root-id <id> --policy-type TAG_POLICY",
                "params": [
                    field("RootId", "Root ID", True, placeholder="r-xxxx"),
                    field("PolicyType", "Policy type", True, default="SERVICE_CONTROL_POLICY"),
                ],
                "run": _org("DisablePolicyType", build=_org_pair("RootId", "PolicyType")),
            },
            {
                "id": "tag-resource",
                "label": "Tag resource",
                "cli": "aws organizations tag-resource --resource-id <id> --tags Key=team,Value=platform",
                "params": [
                    field("ResourceId", "Resource ID", True, placeholder="ou-xxxx, an account ID or p-xxxx"),
                    field("Tags", "Tags", True, placeholder="team=platform, env=dev"),
                ],
                "run": _org("TagResource", build=_org_tag_resource),
            },
            {
                "id": "untag-resource",
                "label": "Untag resource",
                "cli": "aws organizations untag-resource --resource-id <id> --tag-keys team env",
                "params": [
                    field("ResourceId", "Resource ID", True, placeholder="ou-xxxx, an account ID or p-xxxx"),
                    field("TagKeys", "Tag keys", True, placeholder="team, env"),
                ],
                "run": _org("UntagResource", build=_org_untag_resource),
            },
            {
                "id": "list-tags-for-resource",
                "label": "List tags for resource",
                "cli": "aws organizations list-tags-for-resource --resource-id <id>",
                "params": [
                    field("ResourceId", "Resource ID", True, placeholder="ou-xxxx, an account ID or p-xxxx"),
                ],
                "run": _org("ListTagsForResource", names=("ResourceId",)),
            },
        ],
    },
    "acm": {
        "description": "TLS certificates: request or import, read validation state and SANs, and manage tags and options.",
        "operations": [
            {
                "id": "list-certificates",
                "label": "List certificates",
                "cli": "aws acm list-certificates",
                "params": [
                    field("CertificateStatuses", "Certificate statuses", False, placeholder="ISSUED, PENDING_VALIDATION"),
                    field("MaxItems", "Max items", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _acm("ListCertificates", build=_acm_list_body),
            },
            {
                "id": "describe-certificate",
                "label": "Describe certificate",
                "cli": "aws acm describe-certificate --certificate-arn <arn>",
                "params": [field("CertificateArn", "Certificate ARN", True)],
                "run": _acm("DescribeCertificate", names=("CertificateArn",)),
            },
            {
                "id": "get-certificate",
                "label": "Get certificate",
                "cli": "aws acm get-certificate --certificate-arn <arn>",
                "params": [field("CertificateArn", "Certificate ARN", True)],
                "run": _acm("GetCertificate", names=("CertificateArn",)),
            },
            {
                "id": "request-certificate",
                "label": "Request certificate",
                "cli": "aws acm request-certificate --domain-name <domain>",
                "params": [
                    field("DomainName", "Domain name", True, placeholder="www.example.com"),
                    field("SubjectAlternativeNames", "Subject alternative names", False, placeholder="www.example.com, api.example.com"),
                    field("ValidationMethod", "Validation method", False, default="DNS", placeholder="DNS or EMAIL"),
                    field("KeyAlgorithm", "Key algorithm", False, default="RSA_2048", placeholder="RSA_2048, ECDSA_P256 or ECDSA_P384"),
                    field("CertificateTransparencyLoggingPreference", "Certificate transparency logging", False, default="ENABLED", placeholder="ENABLED or DISABLED"),
                    field("Export", "Allow export", False, default="DISABLED", placeholder="DISABLED or ENABLED"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                ],
                "run": _acm("RequestCertificate", build=_acm_request_body),
            },
            {
                "id": "import-certificate",
                "label": "Import certificate",
                "cli": "aws acm import-certificate --certificate file://cert.pem --private-key file://key.pem",
                "params": [
                    field("CertificateArn", "Certificate ARN (optional)"),
                    field("Certificate", "Certificate (PEM)", True, kind="textarea", placeholder="-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----"),
                    field("CertificateChain", "Certificate chain (PEM)", False, kind="textarea"),
                    field("PrivateKey", "Private key (PEM)", True, kind="textarea", placeholder="Paste the PEM private key matching the certificate"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                ],
                "run": _acm("ImportCertificate", build=_acm_import_body),
            },
            {
                "id": "delete-certificate",
                "label": "Delete certificate",
                "cli": "aws acm delete-certificate --certificate-arn <arn>",
                "destructive": True,
                "params": [field("CertificateArn", "Certificate ARN", True)],
                "run": _acm("DeleteCertificate", names=("CertificateArn",)),
            },
            {
                "id": "renew-certificate",
                "label": "Renew certificate",
                "cli": "aws acm renew-certificate --certificate-arn <arn>",
                "params": [field("CertificateArn", "Certificate ARN", True)],
                "run": _acm("RenewCertificate", names=("CertificateArn",)),
            },
            {
                "id": "update-certificate-options",
                "label": "Update certificate options",
                "cli": "aws acm update-certificate-options --certificate-arn <arn> --options CertificateTransparencyLoggingPreference=ENABLED",
                "params": [
                    field("CertificateArn", "Certificate ARN", True),
                    field("CertificateTransparencyLoggingPreference", "Certificate transparency logging", True, default="ENABLED", placeholder="ENABLED or DISABLED"),
                ],
                "run": _acm("UpdateCertificateOptions", build=_acm_options_body),
            },
            {
                "id": "resend-validation-email",
                "label": "Resend validation email",
                "cli": "aws acm resend-validation-email --certificate-arn <arn> --domain <domain> --validation-domain <domain>",
                "params": [
                    field("CertificateArn", "Certificate ARN", True),
                    field("Domain", "Domain", True),
                    field("ValidationDomain", "Validation domain", True),
                ],
                "run": _acm("ResendValidationEmail", build=_acm_resend_body),
            },
            {
                "id": "add-tags-to-certificate",
                "label": "Add tags",
                "cli": "aws acm add-tags-to-certificate --certificate-arn <arn> --tags Key=…,Value=…",
                "params": [
                    field("CertificateArn", "Certificate ARN", True),
                    field("Tags", "Tags", True, placeholder="team=platform, env=dev"),
                ],
                "run": _acm("AddTagsToCertificate", build=_acm_add_tags_body),
            },
            {
                "id": "remove-tags-from-certificate",
                "label": "Remove tags",
                "cli": "aws acm remove-tags-from-certificate --certificate-arn <arn> --tags Key=…",
                "destructive": True,
                "params": [
                    field("CertificateArn", "Certificate ARN", True),
                    field("TagKeys", "Tag keys", True, placeholder="team, env"),
                ],
                "run": _acm("RemoveTagsFromCertificate", build=_acm_remove_tags_body),
            },
            {
                "id": "list-tags-for-certificate",
                "label": "List tags",
                "cli": "aws acm list-tags-for-certificate --certificate-arn <arn>",
                "params": [field("CertificateArn", "Certificate ARN", True)],
                "run": _acm("ListTagsForCertificate", names=("CertificateArn",)),
            },
        ],
    },
    "kms": {
        "description": "Encryption keys, aliases, policies, rotation, imported material and grants.",
        "operations": [
            {
                "id": "list-keys",
                "label": "List keys",
                "cli": "aws kms list-keys",
                "params": [
                    field("Limit", "Limit", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _kms("ListKeys", build=_kms_list_body),
            },
            {
                "id": "describe-key",
                "label": "Describe key",
                "cli": "aws kms describe-key --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("DescribeKey", names=("KeyId",)),
            },
            {
                "id": "get-public-key",
                "label": "Get public key",
                "cli": "aws kms get-public-key --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("GetPublicKey", names=("KeyId",)),
            },
            {
                "id": "create-key",
                "label": "Create key",
                "cli": "aws kms create-key --description <text>",
                "params": [
                    field("Description", "Description"),
                    field("KeyUsage", "Key usage", False, default="ENCRYPT_DECRYPT", placeholder="ENCRYPT_DECRYPT, SIGN_VERIFY, GENERATE_VERIFY_MAC or KEY_AGREEMENT"),
                    field("KeySpec", "Key spec", False, default="SYMMETRIC_DEFAULT", placeholder="SYMMETRIC_DEFAULT, RSA_2048, ECC_NIST_P256, HMAC_256 …"),
                    field("Origin", "Key material origin", False, default="AWS_KMS", placeholder="AWS_KMS or EXTERNAL"),
                    field("MultiRegion", "Multi-Region", False, placeholder="true"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                    field("Policy", "Key policy (JSON)", False, kind="textarea"),
                    field("BypassPolicyLockoutSafetyCheck", "Bypass policy lockout safety check", False, placeholder="false"),
                ],
                "run": _kms("CreateKey", build=_kms_create_key_body),
            },
            {
                "id": "replicate-key",
                "label": "Replicate key",
                "cli": "aws kms replicate-key --key-id <id> --replica-region <region>",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("ReplicaRegion", "Replica region", True, placeholder="us-west-2"),
                    field("Description", "Description"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                    field("Policy", "Key policy (JSON)", False, kind="textarea"),
                ],
                "run": _kms("ReplicateKey", build=_kms_replicate_key_body),
            },
            {
                "id": "update-key-description",
                "label": "Update key description",
                "cli": "aws kms update-key-description --key-id <id> --description <text>",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("Description", "Description"),
                ],
                "run": _kms("UpdateKeyDescription", build=_kms_description_body),
            },
            {
                "id": "enable-key",
                "label": "Enable key",
                "cli": "aws kms enable-key --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("EnableKey", names=("KeyId",)),
            },
            {
                "id": "disable-key",
                "label": "Disable key",
                "cli": "aws kms disable-key --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("DisableKey", names=("KeyId",)),
            },
            {
                "id": "schedule-key-deletion",
                "label": "Schedule key deletion",
                "cli": "aws kms schedule-key-deletion --key-id <id> --pending-window-in-days <days>",
                "destructive": True,
                "params": [
                    field("KeyId", "Key ID", True),
                    field("PendingWindowInDays", "Pending window in days", False, kind="number", default="30"),
                ],
                "run": _kms("ScheduleKeyDeletion", build=_kms_schedule_deletion_body),
            },
            {
                "id": "cancel-key-deletion",
                "label": "Cancel key deletion",
                "cli": "aws kms cancel-key-deletion --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("CancelKeyDeletion", names=("KeyId",)),
            },
            {
                "id": "enable-key-rotation",
                "label": "Enable key rotation",
                "cli": "aws kms enable-key-rotation --key-id <id>",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("RotationPeriodInDays", "Rotation period in days", False, kind="number", default="365"),
                ],
                "run": _kms("EnableKeyRotation", build=_kms_rotation_body),
            },
            {
                "id": "disable-key-rotation",
                "label": "Disable key rotation",
                "cli": "aws kms disable-key-rotation --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("DisableKeyRotation", names=("KeyId",)),
            },
            {
                "id": "get-key-rotation-status",
                "label": "Get key rotation status",
                "cli": "aws kms get-key-rotation-status --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("GetKeyRotationStatus", names=("KeyId",)),
            },
            {
                "id": "get-key-policy",
                "label": "Get key policy",
                "cli": "aws kms get-key-policy --key-id <id> --policy-name default",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("PolicyName", "Policy name", False, default="default"),
                ],
                "run": _kms("GetKeyPolicy", build=_kms_policy_body),
            },
            {
                "id": "put-key-policy",
                "label": "Put key policy",
                "cli": "aws kms put-key-policy --key-id <id> --policy-name default --policy file://policy.json",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("PolicyName", "Policy name", False, default="default"),
                    field("Policy", "Key policy (JSON)", True, kind="textarea"),
                    field("BypassPolicyLockoutSafetyCheck", "Bypass policy lockout safety check", False, placeholder="false"),
                ],
                "run": _kms("PutKeyPolicy", build=_kms_put_policy_body),
            },
            {
                "id": "list-key-policies",
                "label": "List key policies",
                "cli": "aws kms list-key-policies --key-id <id>",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("Limit", "Limit", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _kms("ListKeyPolicies", build=_kms_key_body),
            },
            {
                "id": "create-alias",
                "label": "Create alias",
                "cli": "aws kms create-alias --alias-name <alias> --target-key-id <id>",
                "params": [
                    field("AliasName", "Alias name", True, placeholder="alias/my-key"),
                    field("TargetKeyId", "Target key ID", True),
                ],
                "run": _kms("CreateAlias", build=_kms_create_alias_body),
            },
            {
                "id": "delete-alias",
                "label": "Delete alias",
                "cli": "aws kms delete-alias --alias-name <alias>",
                "destructive": True,
                "params": [field("AliasName", "Alias name", True, placeholder="alias/my-key")],
                "run": _kms("DeleteAlias", build=_kms_delete_alias_body),
            },
            {
                "id": "list-aliases",
                "label": "List aliases",
                "cli": "aws kms list-aliases",
                "params": [
                    field("KeyId", "Key ID"),
                    field("Limit", "Limit", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _kms("ListAliases", build=_kms_aliases_body),
            },
            {
                "id": "update-alias",
                "label": "Update alias",
                "cli": "aws kms update-alias --alias-name <alias> --target-key-id <id>",
                "params": [
                    field("AliasName", "Alias name", True, placeholder="alias/my-key"),
                    field("TargetKeyId", "Target key ID", True),
                ],
                "run": _kms("UpdateAlias", build=_kms_update_alias_body),
            },
            {
                "id": "tag-resource",
                "label": "Tag resource",
                "cli": "aws kms tag-resource --key-id <id> --tags TagKey=…,TagValue=…",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("Tags", "Tags", True, placeholder="team=platform, env=dev"),
                ],
                "run": _kms("TagResource", build=_kms_tag_resource_body),
            },
            {
                "id": "untag-resource",
                "label": "Untag resource",
                "cli": "aws kms untag-resource --key-id <id> --tag-keys <key>",
                "destructive": True,
                "params": [
                    field("KeyId", "Key ID", True),
                    field("TagKeys", "Tag keys", True, placeholder="team, env"),
                ],
                "run": _kms("UntagResource", build=_kms_untag_resource_body),
            },
            {
                "id": "list-resource-tags",
                "label": "List resource tags",
                "cli": "aws kms list-resource-tags --key-id <id>",
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("ListResourceTags", names=("KeyId",)),
            },
            {
                "id": "get-parameters-for-import",
                "label": "Get parameters for import",
                "cli": "aws kms get-parameters-for-import --key-id <id> --wrapping-algorithm RSAES_OAEP_SHA_256 --wrapping-key-spec RSA_2048",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("WrappingAlgorithm", "Wrapping algorithm", False, default="RSAES_OAEP_SHA_256"),
                    field("WrappingKeySpec", "Wrapping key spec", False, default="RSA_2048"),
                ],
                "run": _kms("GetParametersForImport", build=_kms_parameters_for_import_body),
            },
            {
                "id": "import-key-material",
                "label": "Import key material",
                "cli": "aws kms import-key-material --key-id <id> --import-token <token> --encrypted-key-material fileb://material.bin",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("ImportToken", "Import token", True, kind="textarea"),
                    field("EncryptedKeyMaterial", "Encrypted key material (base64)", True, kind="textarea"),
                    field("ExpirationModel", "Expiration model", False, default="KEY_MATERIAL_DOES_NOT_EXPIRE", placeholder="KEY_MATERIAL_DOES_NOT_EXPIRE or KEY_MATERIAL_EXPIRES"),
                    field("ValidTo", "Valid to (Unix seconds)", False, placeholder="1893456000"),
                ],
                "run": _kms("ImportKeyMaterial", build=_kms_import_material_body),
            },
            {
                "id": "delete-imported-key-material",
                "label": "Delete imported key material",
                "cli": "aws kms delete-imported-key-material --key-id <id>",
                "destructive": True,
                "params": [field("KeyId", "Key ID", True)],
                "run": _kms("DeleteImportedKeyMaterial", names=("KeyId",)),
            },
            {
                "id": "create-grant",
                "label": "Create grant",
                "cli": "aws kms create-grant --key-id <id> --grantee-principal <arn> --operations Encrypt Decrypt",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("GranteePrincipal", "Grantee principal", True, placeholder="arn:aws:iam::111111111111:role/example"),
                    field("Operations", "Operations", True, placeholder="Encrypt, Decrypt"),
                    field("Name", "Grant name"),
                    field("RetiringPrincipal", "Retiring principal"),
                    field("DryRun", "Dry run", False, placeholder="false"),
                ],
                "run": _kms("CreateGrant", build=_kms_create_grant_body),
            },
            {
                "id": "list-grants",
                "label": "List grants",
                "cli": "aws kms list-grants --key-id <id>",
                "params": [
                    field("KeyId", "Key ID", True),
                    field("GrantId", "Grant ID"),
                    field("GranteePrincipal", "Grantee principal"),
                    field("Limit", "Limit", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _kms("ListGrants", build=_kms_list_grants_body),
            },
            {
                "id": "revoke-grant",
                "label": "Revoke grant",
                "cli": "aws kms revoke-grant --key-id <id> --grant-id <id>",
                "destructive": True,
                "params": [
                    field("KeyId", "Key ID", True),
                    field("GrantId", "Grant ID", True),
                ],
                "run": _kms("RevokeGrant", build=_kms_revoke_grant_body),
            },
            {
                "id": "retire-grant",
                "label": "Retire grant",
                "cli": "aws kms retire-grant --grant-token <token>",
                "destructive": True,
                "params": [
                    field("GrantToken", "Grant token", False, kind="textarea"),
                    field("KeyId", "Key ID"),
                    field("GrantId", "Grant ID"),
                ],
                "run": _kms_retire_grant(),
            },
        ],
    },
    "s3": {
        "description": "Buckets and objects. Bucket names are global across accounts.",
        "operations": [
            {
                "id": "create-bucket",
                "label": "Create bucket",
                "cli": "aws s3 mb s3://<bucket>",
                "params": [field("Bucket", "Bucket name", True, placeholder="my-bucket")],
                "run": _s3("PUT", "/{Bucket}", body=_create_bucket_body),
            },
            {
                "id": "delete-bucket",
                "label": "Delete bucket",
                "cli": "aws s3 rb s3://<bucket>",
                "destructive": True,
                "params": [field("Bucket", "Bucket name", True)],
                "run": _s3("DELETE", "/{Bucket}"),
            },
            {
                "id": "list-objects",
                "label": "List objects",
                "cli": "aws s3 ls s3://<bucket>",
                "params": [field("Bucket", "Bucket name", True)],
                "run": _s3("GET", "/{Bucket}?list-type=2"),
            },
            {
                "id": "put-object",
                "label": "Put object",
                "cli": "aws s3 cp <file> s3://<bucket>/<key>",
                "params": [
                    field("Bucket", "Bucket name", True),
                    field("Key", "Object key", True),
                    field("Body", "Body", False, kind="textarea", placeholder="contents"),
                ],
                "run": _s3(
                    "PUT", "/{Bucket}/{Key}", body=_object_body, quote_params=("Key",)
                ),
            },
            {
                "id": "delete-object",
                "label": "Delete object",
                "cli": "aws s3 rm s3://<bucket>/<key>",
                "destructive": True,
                "params": [
                    field("Bucket", "Bucket name", True),
                    field("Key", "Object key", True),
                ],
                "run": _s3("DELETE", "/{Bucket}/{Key}", quote_params=("Key",)),
            },
        ],
    },
    "ec2": {
        "description": "Instances, images, VPCs, security, launch templates, Verified Access, transit gateways and Site-to-Site VPN connections.",
        "operations": _ec2_operations(),
    },
    "sqs": {
        "description": "Queues and messages.",
        "operations": [
            {
                "id": "create-queue",
                "label": "Create queue",
                "cli": "aws sqs create-queue --queue-name <name>",
                "params": [field("QueueName", "Queue name", True)],
                "run": _query("sqs", "CreateQueue", version="2012-11-05", names=("QueueName",)),
            },
            {
                "id": "delete-queue",
                "label": "Delete queue",
                "cli": "aws sqs delete-queue --queue-url <url>",
                "destructive": True,
                "params": [field("QueueUrl", "Queue URL", True)],
                "run": _query("sqs", "DeleteQueue", version="2012-11-05", names=("QueueUrl",)),
            },
            {
                "id": "send-message",
                "label": "Send message",
                "cli": "aws sqs send-message --queue-url <url> --message-body <body>",
                "params": [
                    field("QueueUrl", "Queue URL", True),
                    field("MessageBody", "Message body", True, kind="textarea"),
                ],
                "run": _query(
                    "sqs", "SendMessage", version="2012-11-05",
                    names=("QueueUrl", "MessageBody"),
                ),
            },
            {
                "id": "receive-message",
                "label": "Receive message",
                "cli": "aws sqs receive-message --queue-url <url>",
                "params": [
                    field("QueueUrl", "Queue URL", True),
                    field("MaxNumberOfMessages", "Max messages", False, kind="number", default="1"),
                ],
                "run": _query(
                    "sqs", "ReceiveMessage", version="2012-11-05",
                    names=("QueueUrl", "MaxNumberOfMessages"),
                ),
            },
            {
                "id": "purge-queue",
                "label": "Purge queue",
                "cli": "aws sqs purge-queue --queue-url <url>",
                "destructive": True,
                "params": [field("QueueUrl", "Queue URL", True)],
                "run": _query("sqs", "PurgeQueue", version="2012-11-05", names=("QueueUrl",)),
            },
        ],
    },
    "sns": {
        "description": "Topics and publishes.",
        "operations": [
            {
                "id": "create-topic",
                "label": "Create topic",
                "cli": "aws sns create-topic --name <name>",
                "params": [field("Name", "Topic name", True)],
                "run": _query("sns", "CreateTopic", names=("Name",)),
            },
            {
                "id": "delete-topic",
                "label": "Delete topic",
                "cli": "aws sns delete-topic --topic-arn <arn>",
                "destructive": True,
                "params": [field("TopicArn", "Topic ARN", True)],
                "run": _query("sns", "DeleteTopic", names=("TopicArn",)),
            },
            {
                "id": "publish",
                "label": "Publish",
                "cli": "aws sns publish --topic-arn <arn> --message <text>",
                "params": [
                    field("TopicArn", "Topic ARN", True),
                    field("Message", "Message", True, kind="textarea"),
                ],
                "run": _query("sns", "Publish", names=("TopicArn", "Message")),
            },
        ],
    },
    "dynamodb": {
        "description": "Tables, items, backups, exports, imports and streams.",
        "operations": [
            {
                "id": "list-tables",
                "label": "List tables",
                "cli": "aws dynamodb list-tables",
                "params": [],
                "run": _json("dynamodb", "DynamoDB_20120810.ListTables"),
            },
            {
                "id": "create-table",
                "label": "Create table",
                "cli": "aws dynamodb create-table --table-name …",
                "params": [
                    field("TableName", "Table name", True),
                    field("PartitionKey", "Partition key", False, default="pk"),
                    field("PartitionKeyType", "Partition key type", False, default="S"),
                    field("SortKey", "Sort key (optional)"),
                    field("SortKeyType", "Sort key type", False, default="S"),
                    field("AttributeDefinitionsJson", "Attribute definitions (JSON array)", False, kind="textarea"),
                    field("BillingMode", "Billing mode", False, default="PAY_PER_REQUEST"),
                    field("ReadCapacityUnits", "Read capacity units", False, kind="number"),
                    field("WriteCapacityUnits", "Write capacity units", False, kind="number"),
                    field("TableClass", "Table class"),
                    field("DeletionProtection", "Deletion protection", False, kind="boolean"),
                    field("SSEType", "SSE type"),
                    field("KMSMasterKeyId", "KMS master key ID"),
                    field("StreamEnabled", "Stream enabled", False, kind="boolean"),
                    field("StreamViewType", "Stream view type"),
                    field("OnDemandMaxRead", "On-demand max read units", False, kind="number"),
                    field("OnDemandMaxWrite", "On-demand max write units", False, kind="number"),
                    field("WarmReadUnitsPerSecond", "Warm read units per second", False, kind="number"),
                    field("WarmWriteUnitsPerSecond", "Warm write units per second", False, kind="number"),
                    field("GlobalSecondaryIndexesJson", "Global secondary indexes (JSON array)", False, kind="textarea"),
                    field("LocalSecondaryIndexesJson", "Local secondary indexes (JSON array)", False, kind="textarea"),
                    field("VectorIndexesJson", "Vector indexes (JSON array)", False, kind="textarea"),
                    field("ResourcePolicy", "Resource-based policy (JSON)", False, kind="textarea"),
                    field("TagsJson", "Tags (JSON object)", False, kind="textarea"),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.CreateTable", build=_create_table
                ),
            },
            {
                "id": "describe-table",
                "label": "Describe table",
                "cli": "aws dynamodb describe-table --table-name <name>",
                "params": [field("TableName", "Table name", True)],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeTable",
                    names=("TableName",),
                ),
            },
            {
                "id": "update-table",
                "label": "Update table",
                "cli": "aws dynamodb update-table --table-name <name> …",
                "params": [
                    field("TableName", "Table name", True),
                    field("UpdateJson", "Update request (JSON object)", False, kind="textarea"),
                    field("BillingMode", "Billing mode"),
                    field("ReadCapacityUnits", "Read capacity units", False, kind="number"),
                    field("WriteCapacityUnits", "Write capacity units", False, kind="number"),
                    field("TableClass", "Table class"),
                    field("DeletionProtection", "Deletion protection", False, kind="boolean"),
                    field("SSEEnabled", "SSE enabled", False, kind="boolean"),
                    field("SSEType", "SSE type"),
                    field("KMSMasterKeyId", "KMS master key ID"),
                    field("StreamEnabled", "Stream enabled", False, kind="boolean"),
                    field("StreamViewType", "Stream view type"),
                    field("OnDemandMaxRead", "On-demand max read units", False, kind="number"),
                    field("OnDemandMaxWrite", "On-demand max write units", False, kind="number"),
                    field("WarmReadUnitsPerSecond", "Warm read units per second", False, kind="number"),
                    field("WarmWriteUnitsPerSecond", "Warm write units per second", False, kind="number"),
                    field("AttributeDefinitionsJson", "Attribute definitions (JSON array)", False, kind="textarea"),
                    field("GlobalSecondaryIndexUpdatesJson", "GSI updates (JSON array)", False, kind="textarea"),
                    field("VectorIndexUpdatesJson", "Vector index updates (JSON array)", False, kind="textarea"),
                    field("ReplicaUpdatesJson", "Replica updates (JSON array)", False, kind="textarea"),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.UpdateTable", build=_update_table
                ),
            },
            {
                "id": "delete-table",
                "label": "Delete table",
                "cli": "aws dynamodb delete-table --table-name <name>",
                "destructive": True,
                "params": [field("TableName", "Table name", True)],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.DeleteTable", names=("TableName",)
                ),
            },
            {
                "id": "scan",
                "label": "Scan table",
                "cli": "aws dynamodb scan --table-name <name>",
                "params": [
                    field("TableName", "Table name", True),
                    field("IndexName", "Index name"),
                    field("Limit", "Limit", False, kind="number"),
                    field("FilterExpression", "Filter expression"),
                    field("ProjectionExpression", "Projection expression"),
                    field("ExpressionAttributeNamesJson", "Expression attribute names (JSON)", False, kind="textarea"),
                    field("ExpressionAttributeValuesJson", "Expression attribute values (JSON)", False, kind="textarea"),
                    field("ExclusiveStartKeyJson", "Exclusive start key (JSON)", False, kind="textarea"),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.Scan", build=_scan),
            },
            {
                "id": "query",
                "label": "Query by key",
                "cli": "aws dynamodb query --table-name <name> --key-condition-expression …",
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "KeyJson",
                        "Key (JSON object)",
                        False,
                        kind="textarea",
                        placeholder='{"pk": "one"}',
                    ),
                    field("KeyConditionExpression", "Key condition expression"),
                    field("IndexName", "Index name"),
                    field("Limit", "Limit", False, kind="number"),
                    field("FilterExpression", "Filter expression"),
                    field("ProjectionExpression", "Projection expression"),
                    field("ExpressionAttributeNamesJson", "Expression attribute names (JSON)", False, kind="textarea"),
                    field("ExpressionAttributeValuesJson", "Expression attribute values (JSON)", False, kind="textarea"),
                    field("ExclusiveStartKeyJson", "Exclusive start key (JSON)", False, kind="textarea"),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.Query", build=_ddb_query),
            },
            {
                "id": "get-item",
                "label": "Get item",
                "cli": "aws dynamodb get-item --table-name <name> --key '{…}'",
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "KeyJson",
                        "Key (JSON object)",
                        True,
                        kind="textarea",
                        placeholder='{"pk": "one"}',
                    ),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.GetItem", build=_key_body),
            },
            {
                "id": "put-item",
                "label": "Put item",
                "cli": "aws dynamodb put-item --table-name … --item '{…}'",
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "ItemJson",
                        "Item (JSON object)",
                        True,
                        kind="textarea",
                        placeholder='{"pk": "one", "value": "hello"}',
                    ),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.PutItem", build=_put_item),
            },
            {
                "id": "update-item",
                "label": "Update item",
                "cli": "aws dynamodb update-item --table-name … --key '{…}' --update-expression …",
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "KeyJson",
                        "Key (JSON object)",
                        True,
                        kind="textarea",
                        placeholder='{"pk": "one"}',
                    ),
                    field(
                        "AttributesJson",
                        "Attributes to set (JSON object)",
                        True,
                        kind="textarea",
                        placeholder='{"value": "second"}',
                    ),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.UpdateItem", build=_update_item
                ),
            },
            {
                "id": "delete-item",
                "label": "Delete item",
                "cli": "aws dynamodb delete-item --table-name <name> --key '{…}'",
                "destructive": True,
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "KeyJson",
                        "Key (JSON object)",
                        True,
                        kind="textarea",
                        placeholder='{"pk": "one"}',
                    ),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.DeleteItem", build=_delete_item
                ),
            },
            {
                "id": "batch-write-item",
                "label": "Batch write items",
                "cli": "aws dynamodb batch-write-item --request-items '{…}'",
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "ItemsJson",
                        "Items to put (JSON array)",
                        False,
                        kind="textarea",
                        placeholder='[{"pk": "one", "value": "hello"}]',
                    ),
                    field(
                        "DeleteKeysJson",
                        "Keys to delete (JSON array)",
                        False,
                        kind="textarea",
                        placeholder='[{"pk": "old"}]',
                    ),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.BatchWriteItem", build=_batch_write
                ),
            },
            {
                "id": "batch-get-item",
                "label": "Batch get items",
                "cli": "aws dynamodb batch-get-item --request-items '{…}'",
                "params": [
                    field("TableName", "Table name", True),
                    field("KeysJson", "Keys (JSON array)", True, kind="textarea", placeholder='[{"pk": "one"}]'),
                    field("ProjectionExpression", "Projection expression"),
                    field("ReturnConsumedCapacity", "Return consumed capacity"),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.BatchGetItem", build=_batch_get),
            },
            {
                "id": "transact-write-items",
                "label": "Transaction write",
                "cli": "aws dynamodb transact-write-items --transact-items '[…]'",
                "params": [
                    field("TransactItemsJson", "Transact items (JSON array)", True, kind="textarea"),
                    field("ClientRequestToken", "Client request token"),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.TransactWriteItems", build=_transact_write
                ),
            },
            {
                "id": "transact-get-items",
                "label": "Transaction get",
                "cli": "aws dynamodb transact-get-items --transact-items '[…]'",
                "params": [
                    field("TransactItemsJson", "Transact items (JSON array)", True, kind="textarea"),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.TransactGetItems", build=_transact_get
                ),
            },
            {
                "id": "describe-ttl",
                "label": "Describe TTL",
                "cli": "aws dynamodb describe-time-to-live --table-name <name>",
                "params": [field("TableName", "Table name", True)],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeTimeToLive",
                    names=("TableName",),
                ),
            },
            {
                "id": "update-ttl",
                "label": "Update TTL",
                "cli": "aws dynamodb update-time-to-live --table-name <name> …",
                "params": [
                    field("TableName", "Table name", True),
                    field("AttributeName", "TTL attribute", False, default="expires_at"),
                    field("Enabled", "Enabled", False, kind="boolean", default="true"),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.UpdateTimeToLive", build=_time_to_live
                ),
            },
            {
                "id": "describe-pitr",
                "label": "Describe point-in-time recovery",
                "cli": "aws dynamodb describe-continuous-backups --table-name <name>",
                "params": [field("TableName", "Table name", True)],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeContinuousBackups",
                    names=("TableName",),
                ),
            },
            {
                "id": "update-pitr",
                "label": "Update point-in-time recovery",
                "cli": "aws dynamodb update-continuous-backups --table-name <name> …",
                "params": [
                    field("TableName", "Table name", True),
                    field("Enabled", "Enabled", False, kind="boolean", default="true"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.UpdateContinuousBackups",
                    build=_continuous_backups,
                ),
            },
            {
                "id": "describe-endpoints",
                "label": "Describe endpoints",
                "cli": "aws dynamodb describe-endpoints",
                "params": [],
                "run": _json("dynamodb", "DynamoDB_20120810.DescribeEndpoints"),
            },
            {
                "id": "list-tags",
                "label": "List tags",
                "cli": "aws dynamodb list-tags-of-resource --resource-arn <arn>",
                "params": [field("TableName", "Table name", True)],
                "run": _tagged(
                    "DynamoDB_20120810.ListTagsOfResource", _list_tags
                ),
            },
            {
                "id": "tag-resource",
                "label": "Tag table",
                "cli": "aws dynamodb tag-resource --resource-arn <arn> --tags '[…]'",
                "params": [
                    field("TableName", "Table name", True),
                    field(
                        "TagsJson",
                        "Tags (JSON object)",
                        True,
                        kind="textarea",
                        placeholder='{"team": "platform"}',
                    ),
                ],
                "run": _tagged("DynamoDB_20120810.TagResource", _tag_resource),
            },
            {
                "id": "untag-resource",
                "label": "Remove tags",
                "cli": "aws dynamodb untag-resource --resource-arn <arn> --tag-keys <key>",
                "destructive": True,
                "params": [
                    field("TableName", "Table name", True),
                    field("TagKeys", "Tag keys (comma separated)", True),
                ],
                "run": _tagged("DynamoDB_20120810.UntagResource", _untag_resource),
            },
            {
                "id": "enable-kinesis-streaming",
                "label": "Enable Kinesis streaming destination",
                "cli": "aws dynamodb enable-kinesis-streaming-destination --table-name <name> --stream-arn <arn>",
                "params": [
                    field("TableName", "Table name", True),
                    field("StreamArn", "Kinesis stream ARN", True),
                    field("Precision", "Precision"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.EnableKinesisStreamingDestination",
                    build=lambda params: _kinesis_destination(params),
                ),
            },
            {
                "id": "disable-kinesis-streaming",
                "label": "Disable Kinesis streaming destination",
                "cli": "aws dynamodb disable-kinesis-streaming-destination --table-name <name> --stream-arn <arn>",
                "params": [
                    field("TableName", "Table name", True),
                    field("StreamArn", "Kinesis stream ARN", True),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DisableKinesisStreamingDestination",
                    build=lambda params: _kinesis_destination(params),
                ),
            },
            {
                "id": "describe-kinesis-streaming",
                "label": "Describe Kinesis streaming destinations",
                "cli": "aws dynamodb describe-kinesis-streaming-destination --table-name <name>",
                "params": [field("TableName", "Table name", True)],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeKinesisStreamingDestination",
                    names=("TableName",),
                ),
            },
            {
                "id": "update-kinesis-streaming",
                "label": "Update Kinesis streaming destination",
                "cli": "aws dynamodb update-kinesis-streaming-destination --table-name <name> --stream-arn <arn>",
                "params": [
                    field("TableName", "Table name", True),
                    field("StreamArn", "Kinesis stream ARN", True),
                    field("Precision", "Precision"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.UpdateKinesisStreamingDestination",
                    build=lambda params: _kinesis_destination(params, update=True),
                ),
            },
            {
                "id": "execute-statement",
                "label": "Run PartiQL statement",
                "cli": "aws dynamodb execute-statement --statement '<PartiQL>'",
                "params": [
                    field("Statement", "Statement", True, kind="textarea"),
                    field("ParametersJson", "Parameters (JSON array)", False, kind="textarea"),
                    field("Limit", "Limit", False, kind="number"),
                    field("NextToken", "Next token"),
                    field("ConsistentRead", "Consistent read", False, kind="boolean"),
                    field("ReturnConsumedCapacity", "Return consumed capacity"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.ExecuteStatement",
                    build=_partiql_statement,
                ),
            },
            {
                "id": "batch-execute-statement",
                "label": "Run PartiQL batch",
                "cli": "aws dynamodb batch-execute-statement --statements '[…]'",
                "params": [
                    field("StatementsJson", "Statements (JSON array)", True, kind="textarea"),
                    field("ReturnConsumedCapacity", "Return consumed capacity"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.BatchExecuteStatement",
                    build=_partiql_batch,
                ),
            },
            {
                "id": "execute-transaction",
                "label": "Run PartiQL transaction",
                "cli": "aws dynamodb execute-transaction --transact-statements '[…]'",
                "params": [
                    field("TransactStatementsJson", "Transact statements (JSON array)", True, kind="textarea"),
                    field("ClientRequestToken", "Client request token"),
                    field("ReturnConsumedCapacity", "Return consumed capacity"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.ExecuteTransaction",
                    build=_partiql_transaction,
                ),
            },
            {
                "id": "update-contributor-insights",
                "label": "Update Contributor Insights",
                "cli": "aws dynamodb update-contributor-insights --table-name <name> --contributor-insights-action ENABLE",
                "params": [
                    field("TableName", "Table name", True),
                    field("Action", "Action (ENABLE or DISABLE)", True),
                    field("IndexName", "Index name"),
                    field("ContributorInsightsMode", "Contributor Insights mode"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.UpdateContributorInsights",
                    build=_contributor_insights_update,
                ),
            },
            {
                "id": "describe-contributor-insights",
                "label": "Describe Contributor Insights",
                "cli": "aws dynamodb describe-contributor-insights --table-name <name>",
                "params": [
                    field("TableName", "Table name", True),
                    field("IndexName", "Index name"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeContributorInsights",
                    build=_contributor_insights_describe,
                ),
            },
            {
                "id": "list-contributor-insights",
                "label": "List Contributor Insights",
                "cli": "aws dynamodb list-contributor-insights",
                "params": [
                    field("TableName", "Table name"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.ListContributorInsights",
                    build=_contributor_insights_list,
                ),
            },
            {
                "id": "put-resource-policy",
                "label": "Put resource-based policy",
                "cli": "aws dynamodb put-resource-policy --resource-arn <arn> --policy '<json>'",
                "params": [
                    field("TableName", "Table name", True),
                    field("Policy", "Policy (JSON)", True, kind="textarea"),
                    field("ExpectedRevisionId", "Expected revision ID"),
                ],
                "run": _ddb_call(
                    "DynamoDB_20120810.PutResourcePolicy", _resource_policy_put
                ),
            },
            {
                "id": "get-resource-policy",
                "label": "Get resource-based policy",
                "cli": "aws dynamodb get-resource-policy --resource-arn <arn>",
                "params": [field("TableName", "Table name", True)],
                "run": _ddb_call(
                    "DynamoDB_20120810.GetResourcePolicy", _resource_policy_get
                ),
            },
            {
                "id": "delete-resource-policy",
                "label": "Delete resource-based policy",
                "cli": "aws dynamodb delete-resource-policy --resource-arn <arn>",
                "destructive": True,
                "params": [
                    field("TableName", "Table name", True),
                    field("ExpectedRevisionId", "Expected revision ID"),
                ],
                "run": _ddb_call(
                    "DynamoDB_20120810.DeleteResourcePolicy", _resource_policy_delete
                ),
            },
            {
                "id": "export-table-to-point-in-time",
                "label": "Export table to S3",
                "cli": "aws dynamodb export-table-to-point-in-time --table-arn <arn> --s3-bucket <bucket>",
                "params": [
                    field("TableName", "Table name", True),
                    field("S3Bucket", "S3 bucket", True),
                    field("S3Prefix", "S3 prefix"),
                    field("ExportFormat", "Export format", False, default="DYNAMODB_JSON"),
                    field("ExportType", "Export type"),
                    field("S3SseAlgorithm", "S3 SSE algorithm"),
                    field("S3SseKmsKeyId", "S3 SSE KMS key ID"),
                    field("ExportTime", "Export time"),
                ],
                "run": _ddb_call(
                    "DynamoDB_20120810.ExportTableToPointInTime", _export_create
                ),
            },
            {
                "id": "describe-export",
                "label": "Describe export",
                "cli": "aws dynamodb describe-export --export-arn <arn>",
                "params": [field("ExportArn", "Export ARN", True)],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeExport",
                    names=("ExportArn",),
                ),
            },
            {
                "id": "list-exports",
                "label": "List exports",
                "cli": "aws dynamodb list-exports",
                "params": [
                    field("TableName", "Table name"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _ddb_call("DynamoDB_20120810.ListExports", _export_list),
            },
            {
                "id": "import-table",
                "label": "Import table from S3",
                "cli": "aws dynamodb import-table --s3-bucket-source '{…}' --input-format DYNAMODB_JSON --table-creation-parameters '{…}'",
                "params": [
                    field("TableName", "Table name", True),
                    field("PartitionKey", "Partition key", False, default="pk"),
                    field("PartitionKeyType", "Partition key type", False, default="S"),
                    field("SortKey", "Sort key (optional)"),
                    field("SortKeyType", "Sort key type", False, default="S"),
                    field("S3Bucket", "S3 bucket", True),
                    field("S3KeyPrefix", "S3 key prefix"),
                    field("InputFormat", "Input format", False, default="DYNAMODB_JSON"),
                    field("InputCompressionType", "Compression type"),
                    field("InputFormatOptionsJson", "Input format options (JSON)", False, kind="textarea"),
                    field("TableCreationParametersJson", "Table creation parameters (JSON)", False, kind="textarea"),
                ],
                "run": _json(
                    "dynamodb", "DynamoDB_20120810.ImportTable", build=_import_table_body
                ),
            },
            {
                "id": "describe-import",
                "label": "Describe import",
                "cli": "aws dynamodb describe-import --import-arn <arn>",
                "params": [field("ImportArn", "Import ARN", True)],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.DescribeImport",
                    names=("ImportArn",),
                ),
            },
            {
                "id": "list-imports",
                "label": "List imports",
                "cli": "aws dynamodb list-imports",
                "params": [
                    field("TableName", "Table name"),
                    field("PageSize", "Page size", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _ddb_call("DynamoDB_20120810.ListImports", _import_list),
            },
            {
                "id": "create-backup",
                "label": "Create backup",
                "cli": "aws dynamodb create-backup --table-name <name> --backup-name <name>",
                "params": [
                    field("TableName", "Table name", True),
                    field("BackupName", "Backup name", True),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.CreateBackup", names=("TableName", "BackupName")),
            },
            {
                "id": "describe-backup",
                "label": "Describe backup",
                "cli": "aws dynamodb describe-backup --backup-arn <arn>",
                "params": [field("BackupArn", "Backup ARN", True)],
                "run": _json("dynamodb", "DynamoDB_20120810.DescribeBackup", names=("BackupArn",)),
            },
            {
                "id": "delete-backup",
                "label": "Delete backup",
                "cli": "aws dynamodb delete-backup --backup-arn <arn>",
                "destructive": True,
                "params": [field("BackupArn", "Backup ARN", True)],
                "run": _json("dynamodb", "DynamoDB_20120810.DeleteBackup", names=("BackupArn",)),
            },
            {
                "id": "list-backups",
                "label": "List backups",
                "cli": "aws dynamodb list-backups",
                "params": [
                    field("TableName", "Table name"),
                    field("Limit", "Limit", False, kind="number"),
                    field("ExclusiveStartBackupArn", "Exclusive start backup ARN"),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.ListBackups", build=_backup_list),
            },
            {
                "id": "restore-table-from-backup",
                "label": "Restore table from backup",
                "cli": "aws dynamodb restore-table-from-backup --target-table-name <name> --backup-arn <arn>",
                "params": [
                    field("TargetTableName", "Target table name", True),
                    field("BackupArn", "Backup ARN", True),
                    field("BillingModeOverride", "Billing mode override"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.RestoreTableFromBackup",
                    build=_restore_backup,
                ),
            },
            {
                "id": "restore-table-to-point-in-time",
                "label": "Restore table to a point in time",
                "cli": "aws dynamodb restore-table-to-point-in-time --source-table-name <name> --target-table-name <name> --use-latest-restorable-time",
                "params": [
                    field("SourceTableName", "Source table name", True),
                    field("TargetTableName", "Target table name", True),
                    field("UseLatestRestorableTime", "Use latest restorable time", False, kind="boolean"),
                    field("RestoreDateTime", "Restore date and time"),
                    field("BillingModeOverride", "Billing mode override"),
                ],
                "run": _json(
                    "dynamodb",
                    "DynamoDB_20120810.RestoreTableToPointInTime",
                    build=_restore_pitr,
                ),
            },
            {
                "id": "describe-limits",
                "label": "Describe account limits",
                "cli": "aws dynamodb describe-limits",
                "params": [],
                "run": _json("dynamodb", "DynamoDB_20120810.DescribeLimits"),
            },
            {
                "id": "search-vectors",
                "label": "Search vectors",
                "cli": "aws dynamodb search-vectors --table-name <name> --index-name <name> --search-vector '[…]' --top-k 10",
                "params": [
                    field("TableName", "Table name", True),
                    field("IndexName", "Vector index name", True),
                    field("SearchVectorJson", "Search vector (JSON array)", True, kind="textarea"),
                    field("TopK", "Top K", False, kind="number", default="10"),
                    field("SearchConditionExpression", "Search condition expression"),
                    field("ProjectionExpression", "Projection expression"),
                    field("ExpressionAttributeNamesJson", "Expression attribute names (JSON)", False, kind="textarea"),
                    field("ExpressionAttributeValuesJson", "Expression attribute values (JSON)", False, kind="textarea"),
                ],
                "run": _json("dynamodb", "DynamoDB_20120810.SearchVectors", build=_search_vectors),
            },
        ],
    },
    "iam": {
        "description": "Identities, policies and access keys (global service).",
        "operations": [
            {
                "id": "get-account-summary",
                "label": "Account summary",
                "cli": "aws iam get-account-summary",
                "params": [],
                "run": _query("iam", "GetAccountSummary"),
            },
            {
                "id": "list-users",
                "label": "List users",
                "cli": "aws iam list-users",
                "params": [field("PathPrefix", "Path prefix")],
                "run": _query("iam", "ListUsers", names=("PathPrefix",)),
            },
            {
                "id": "get-user",
                "label": "Get user",
                "cli": "aws iam get-user --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "GetUser", names=("UserName",)),
            },
            {
                "id": "create-user",
                "label": "Create user",
                "cli": "aws iam create-user --user-name <name>",
                "params": [
                    field("UserName", "User name", True),
                    field("Path", "Path", False, placeholder="/"),
                ],
                "run": _query("iam", "CreateUser", names=("UserName", "Path")),
            },
            {
                "id": "delete-user",
                "label": "Delete user",
                "cli": "aws iam delete-user --user-name <name>",
                "destructive": True,
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "DeleteUser", names=("UserName",)),
            },
            {
                "id": "list-access-keys",
                "label": "List access keys",
                "cli": "aws iam list-access-keys --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "ListAccessKeys", names=("UserName",)),
            },
            {
                "id": "list-groups-for-user",
                "label": "List groups for user",
                "cli": "aws iam list-groups-for-user --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "ListGroupsForUser", names=("UserName",)),
            },
            {
                "id": "list-attached-user-policies",
                "label": "List attached user policies",
                "cli": "aws iam list-attached-user-policies --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query(
                    "iam", "ListAttachedUserPolicies", names=("UserName",)
                ),
            },
            {
                "id": "list-user-policies",
                "label": "List inline user policies",
                "cli": "aws iam list-user-policies --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "ListUserPolicies", names=("UserName",)),
            },
            {
                "id": "list-mfa-devices",
                "label": "List MFA devices",
                "cli": "aws iam list-mfa-devices --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "ListMFADevices", names=("UserName",)),
            },
            {
                "id": "create-virtual-mfa-device",
                "label": "Create virtual MFA device",
                "cli": "aws iam create-virtual-mfa-device --virtual-mfa-device-name <name>",
                "params": [field("VirtualMFADeviceName", "Device name", True)],
                "run": _query(
                    "iam",
                    "CreateVirtualMFADevice",
                    names=("VirtualMFADeviceName",),
                ),
            },
            {
                "id": "enable-mfa-device",
                "label": "Enable MFA device",
                "cli": "aws iam enable-mfa-device --user-name … --serial-number … --authentication-code-1 … --authentication-code-2 …",
                "params": [
                    field("UserName", "User name", True),
                    field("SerialNumber", "Serial number", True),
                    field("AuthenticationCode1", "Code 1", True, placeholder="123456"),
                    field("AuthenticationCode2", "Code 2", True, placeholder="654321"),
                ],
                "run": _query(
                    "iam",
                    "EnableMFADevice",
                    names=(
                        "UserName",
                        "SerialNumber",
                        "AuthenticationCode1",
                        "AuthenticationCode2",
                    ),
                ),
            },
            {
                "id": "list-groups",
                "label": "List groups",
                "cli": "aws iam list-groups",
                "params": [field("PathPrefix", "Path prefix")],
                "run": _query("iam", "ListGroups", names=("PathPrefix",)),
            },
            {
                "id": "get-group",
                "label": "Get group",
                "cli": "aws iam get-group --group-name <name>",
                "params": [field("GroupName", "Group name", True)],
                "run": _query("iam", "GetGroup", names=("GroupName",)),
            },
            {
                "id": "create-group",
                "label": "Create group",
                "cli": "aws iam create-group --group-name <name>",
                "params": [
                    field("GroupName", "Group name", True),
                    field("Path", "Path", False, placeholder="/"),
                ],
                "run": _query("iam", "CreateGroup", names=("GroupName", "Path")),
            },
            {
                "id": "delete-group",
                "label": "Delete group",
                "cli": "aws iam delete-group --group-name <name>",
                "destructive": True,
                "params": [field("GroupName", "Group name", True)],
                "run": _query("iam", "DeleteGroup", names=("GroupName",)),
            },
            {
                "id": "list-attached-group-policies",
                "label": "List attached group policies",
                "cli": "aws iam list-attached-group-policies --group-name <name>",
                "params": [field("GroupName", "Group name", True)],
                "run": _query(
                    "iam", "ListAttachedGroupPolicies", names=("GroupName",)
                ),
            },
            {
                "id": "attach-group-policy",
                "label": "Attach group policy",
                "cli": "aws iam attach-group-policy --group-name … --policy-arn …",
                "params": [
                    field("GroupName", "Group name", True),
                    field("PolicyArn", "Policy ARN", True),
                ],
                "run": _query(
                    "iam", "AttachGroupPolicy", names=("GroupName", "PolicyArn")
                ),
            },
            {
                "id": "detach-group-policy",
                "label": "Detach group policy",
                "cli": "aws iam detach-group-policy --group-name … --policy-arn …",
                "destructive": True,
                "params": [
                    field("GroupName", "Group name", True),
                    field("PolicyArn", "Policy ARN", True),
                ],
                "run": _query(
                    "iam", "DetachGroupPolicy", names=("GroupName", "PolicyArn")
                ),
            },
            {
                "id": "list-group-policies",
                "label": "List inline group policies",
                "cli": "aws iam list-group-policies --group-name <name>",
                "params": [field("GroupName", "Group name", True)],
                "run": _query("iam", "ListGroupPolicies", names=("GroupName",)),
            },
            {
                "id": "delete-group-policy",
                "label": "Delete inline group policy",
                "cli": "aws iam delete-group-policy --group-name … --policy-name …",
                "destructive": True,
                "params": [
                    field("GroupName", "Group name", True),
                    field("PolicyName", "Policy name", True),
                ],
                "run": _query(
                    "iam", "DeleteGroupPolicy", names=("GroupName", "PolicyName")
                ),
            },
            {
                "id": "put-group-policy",
                "label": "Put inline group policy",
                "cli": "aws iam put-group-policy --group-name … --policy-name … --policy-document file://policy.json",
                "params": [
                    field("GroupName", "Group name", True),
                    field("PolicyName", "Policy name", True),
                    field("PolicyDocument", "Policy document (JSON)", True, kind="textarea"),
                ],
                "run": _query(
                    "iam",
                    "PutGroupPolicy",
                    names=("GroupName", "PolicyName", "PolicyDocument"),
                ),
            },
            {
                "id": "get-group-policy",
                "label": "Get inline group policy",
                "cli": "aws iam get-group-policy --group-name … --policy-name …",
                "params": [
                    field("GroupName", "Group name", True),
                    field("PolicyName", "Policy name", True),
                ],
                "run": _query(
                    "iam", "GetGroupPolicy", names=("GroupName", "PolicyName")
                ),
            },
            {
                "id": "add-user-to-group",
                "label": "Add user to group",
                "cli": "aws iam add-user-to-group --group-name … --user-name …",
                "params": [
                    field("GroupName", "Group name", True),
                    field("UserName", "User name", True),
                ],
                "run": _query(
                    "iam", "AddUserToGroup", names=("GroupName", "UserName")
                ),
            },
            {
                "id": "remove-user-from-group",
                "label": "Remove user from group",
                "cli": "aws iam remove-user-from-group --group-name … --user-name …",
                "destructive": True,
                "params": [
                    field("GroupName", "Group name", True),
                    field("UserName", "User name", True),
                ],
                "run": _query(
                    "iam", "RemoveUserFromGroup", names=("GroupName", "UserName")
                ),
            },
            {
                "id": "list-roles",
                "label": "List roles",
                "cli": "aws iam list-roles",
                "params": [field("PathPrefix", "Path prefix")],
                "run": _query("iam", "ListRoles", names=("PathPrefix",)),
            },
            {
                "id": "get-role",
                "label": "Get role",
                "cli": "aws iam get-role --role-name <name>",
                "params": [field("RoleName", "Role name", True)],
                "run": _query("iam", "GetRole", names=("RoleName",)),
            },
            {
                "id": "create-role",
                "label": "Create role",
                "cli": "aws iam create-role --role-name … --assume-role-policy-document file://trust.json",
                "params": [
                    field("RoleName", "Role name", True),
                    field("Path", "Path", False, placeholder="/"),
                    field("Description", "Description"),
                    field("AssumeRolePolicyDocument", "Trust policy (JSON)", True,
                          kind="textarea",
                          placeholder='{"Version": "2012-10-17", "Statement": []}'),
                ],
                "run": _query(
                    "iam",
                    "CreateRole",
                    names=("RoleName", "Path", "Description", "AssumeRolePolicyDocument"),
                ),
            },
            {
                "id": "delete-role",
                "label": "Delete role",
                "cli": "aws iam delete-role --role-name <name>",
                "destructive": True,
                "params": [field("RoleName", "Role name", True)],
                "run": _query("iam", "DeleteRole", names=("RoleName",)),
            },
            {
                "id": "list-attached-role-policies",
                "label": "List attached role policies",
                "cli": "aws iam list-attached-role-policies --role-name <name>",
                "params": [field("RoleName", "Role name", True)],
                "run": _query(
                    "iam", "ListAttachedRolePolicies", names=("RoleName",)
                ),
            },
            {
                "id": "list-role-policies",
                "label": "List inline role policies",
                "cli": "aws iam list-role-policies --role-name <name>",
                "params": [field("RoleName", "Role name", True)],
                "run": _query("iam", "ListRolePolicies", names=("RoleName",)),
            },
            {
                "id": "list-policies",
                "label": "List policies",
                "cli": "aws iam list-policies",
                "params": [
                    field("Scope", "Scope", False, placeholder="Local"),
                    field("PathPrefix", "Path prefix"),
                ],
                "run": _query("iam", "ListPolicies", names=("Scope", "PathPrefix")),
            },
            {
                "id": "get-policy",
                "label": "Get policy",
                "cli": "aws iam get-policy --policy-arn <arn>",
                "params": [field("PolicyArn", "Policy ARN", True)],
                "run": _query("iam", "GetPolicy", names=("PolicyArn",)),
            },
            {
                "id": "create-policy",
                "label": "Create policy",
                "cli": "aws iam create-policy --policy-name … --policy-document file://policy.json",
                "params": [
                    field("PolicyName", "Policy name", True),
                    field("Description", "Description"),
                    field("PolicyDocument", "Policy document (JSON)", True,
                          kind="textarea",
                          placeholder='{"Version": "2012-10-17", "Statement": []}'),
                ],
                "run": _query(
                    "iam",
                    "CreatePolicy",
                    names=("PolicyName", "Description", "PolicyDocument"),
                ),
            },
            {
                "id": "delete-policy",
                "label": "Delete policy",
                "cli": "aws iam delete-policy --policy-arn <arn>",
                "destructive": True,
                "params": [field("PolicyArn", "Policy ARN", True)],
                "run": _query("iam", "DeletePolicy", names=("PolicyArn",)),
            },
            {
                "id": "list-policy-versions",
                "label": "List policy versions",
                "cli": "aws iam list-policy-versions --policy-arn <arn>",
                "params": [field("PolicyArn", "Policy ARN", True)],
                "run": _query("iam", "ListPolicyVersions", names=("PolicyArn",)),
            },
            {
                "id": "list-open-id-connect-providers",
                "label": "List OIDC providers",
                "cli": "aws iam list-open-id-connect-providers",
                "params": [],
                "run": _query("iam", "ListOpenIDConnectProviders"),
            },
            {
                "id": "get-open-id-connect-provider",
                "label": "Get OIDC provider",
                "cli": "aws iam get-open-id-connect-provider --open-id-connect-provider-arn <arn>",
                "params": [field("OpenIDConnectProviderArn", "Provider ARN", True)],
                "run": _query(
                    "iam",
                    "GetOpenIDConnectProvider",
                    names=("OpenIDConnectProviderArn",),
                ),
            },
            {
                "id": "create-open-id-connect-provider",
                "label": "Create OIDC provider",
                "cli": "aws iam create-open-id-connect-provider --url … --client-id-list … --thumbprint-list …",
                "params": [
                    field("Url", "Provider URL", True, placeholder="https://oidc.example.com"),
                    field("ClientIDList.member.1", "Client ID", True),
                    field("ThumbprintList.member.1", "Thumbprint", True),
                ],
                "run": _query(
                    "iam",
                    "CreateOpenIDConnectProvider",
                    names=(
                        "Url",
                        *(
                            f"ClientIDList.member.{index}"
                            for index in range(1, 11)
                        ),
                        *(
                            f"ThumbprintList.member.{index}"
                            for index in range(1, 11)
                        ),
                    ),
                ),
            },
            {
                "id": "delete-open-id-connect-provider",
                "label": "Delete OIDC provider",
                "cli": "aws iam delete-open-id-connect-provider --open-id-connect-provider-arn <arn>",
                "destructive": True,
                "params": [field("OpenIDConnectProviderArn", "Provider ARN", True)],
                "run": _query(
                    "iam",
                    "DeleteOpenIDConnectProvider",
                    names=("OpenIDConnectProviderArn",),
                ),
            },
            {
                "id": "list-saml-providers",
                "label": "List SAML providers",
                "cli": "aws iam list-saml-providers",
                "params": [],
                "run": _query("iam", "ListSAMLProviders"),
            },
            {
                "id": "create-saml-provider",
                "label": "Create SAML provider",
                "cli": "aws iam create-saml-provider --name … --saml-metadata-document file://metadata.xml",
                "params": [
                    field("Name", "Provider name", True),
                    field("SAMLMetadataDocument", "Metadata XML", True, kind="textarea"),
                ],
                "run": _query(
                    "iam",
                    "CreateSAMLProvider",
                    names=("Name", "SAMLMetadataDocument"),
                ),
            },
            {
                "id": "delete-saml-provider",
                "label": "Delete SAML provider",
                "cli": "aws iam delete-saml-provider --saml-provider-arn <arn>",
                "destructive": True,
                "params": [field("SAMLProviderArn", "Provider ARN", True)],
                "run": _query(
                    "iam", "DeleteSAMLProvider", names=("SAMLProviderArn",)
                ),
            },
            {
                "id": "get-saml-provider",
                "label": "Get SAML provider",
                "cli": "aws iam get-saml-provider --saml-provider-arn <arn>",
                "params": [field("SAMLProviderArn", "Provider ARN", True)],
                "run": _query(
                    "iam", "GetSAMLProvider", names=("SAMLProviderArn",)
                ),
            },
            {
                "id": "get-account-password-policy",
                "label": "Get password policy",
                "cli": "aws iam get-account-password-policy",
                "params": [],
                "run": _query("iam", "GetAccountPasswordPolicy"),
            },
            {
                "id": "update-account-password-policy",
                "label": "Update password policy",
                "cli": "aws iam update-account-password-policy --minimum-password-length 12",
                "params": [
                    field("MinimumPasswordLength", "Minimum length"),
                    field("MaxPasswordAge", "Expire after (days)"),
                    field("PasswordReusePrevention", "Reuse prevention (generations)"),
                    field("RequireSymbols", "Require symbols"),
                    field("RequireNumbers", "Require numbers"),
                    field("RequireUppercaseCharacters", "Require upper case"),
                    field("RequireLowercaseCharacters", "Require lower case"),
                    field("AllowUsersToChangePassword", "Allow users to change"),
                ],
                "run": _query(
                    "iam",
                    "UpdateAccountPasswordPolicy",
                    names=(
                        "MinimumPasswordLength",
                        "MaxPasswordAge",
                        "PasswordReusePrevention",
                        "RequireSymbols",
                        "RequireNumbers",
                        "RequireUppercaseCharacters",
                        "RequireLowercaseCharacters",
                        "AllowUsersToChangePassword",
                    ),
                ),
            },
            {
                "id": "delete-account-password-policy",
                "label": "Delete password policy",
                "cli": "aws iam delete-account-password-policy",
                "destructive": True,
                "params": [],
                "run": _query("iam", "DeleteAccountPasswordPolicy"),
            },
            {
                "id": "list-account-aliases",
                "label": "List account aliases",
                "cli": "aws iam list-account-aliases",
                "params": [],
                "run": _query("iam", "ListAccountAliases"),
            },
            {
                "id": "create-account-alias",
                "label": "Create account alias",
                "cli": "aws iam create-account-alias --account-alias <alias>",
                "params": [field("AccountAlias", "Alias", True)],
                "run": _query(
                    "iam", "CreateAccountAlias", names=("AccountAlias",)
                ),
            },
            {
                "id": "delete-account-alias",
                "label": "Delete account alias",
                "cli": "aws iam delete-account-alias --account-alias <alias>",
                "destructive": True,
                "params": [field("AccountAlias", "Alias", True)],
                "run": _query(
                    "iam", "DeleteAccountAlias", names=("AccountAlias",)
                ),
            },
            {
                "id": "generate-credential-report",
                "label": "Generate credential report",
                "cli": "aws iam generate-credential-report",
                "params": [],
                "run": _query("iam", "GenerateCredentialReport"),
            },
            {
                "id": "get-credential-report",
                "label": "Get credential report",
                "cli": "aws iam get-credential-report",
                "params": [],
                "run": _query("iam", "GetCredentialReport"),
            },
            {
                "id": "create-access-key",
                "label": "Create access key",
                "cli": "aws iam create-access-key --user-name <name>",
                "params": [field("UserName", "User name", True)],
                "run": _query("iam", "CreateAccessKey", names=("UserName",)),
            },
            {
                "id": "attach-user-policy",
                "label": "Attach policy",
                "cli": "aws iam attach-user-policy --user-name … --policy-arn …",
                "params": [
                    field("UserName", "User name", True),
                    field("PolicyArn", "Policy ARN", True,
                          placeholder="arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess"),
                ],
                "run": _query(
                    "iam", "AttachUserPolicy", names=("UserName", "PolicyArn")
                ),
            },
            {
                "id": 'update-role-description',
                "label": 'Update Role Description',
                "cli": "aws iam update-role-description",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('Description', 'Description', False),
                ],
                "run": _query("iam", 'UpdateRoleDescription', names=('RoleName', 'Description',)),
            },
            {
                "id": 'update-assume-role-policy',
                "label": 'Update Assume Role Policy',
                "cli": "aws iam update-assume-role-policy",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PolicyDocument', 'PolicyDocument', True, kind="textarea"),
                ],
                "run": _query("iam", 'UpdateAssumeRolePolicy', names=('RoleName', 'PolicyDocument',)),
            },
            {
                "id": 'put-role-permissions-boundary',
                "label": 'Put Role Permissions Boundary',
                "cli": "aws iam put-role-permissions-boundary",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PermissionsBoundary', 'PermissionsBoundary', True),
                ],
                "run": _query("iam", 'PutRolePermissionsBoundary', names=('RoleName', 'PermissionsBoundary',)),
            },
            {
                "id": 'delete-role-permissions-boundary',
                "label": 'Delete Role Permissions Boundary',
                "cli": "aws iam delete-role-permissions-boundary",
                
                "params": [field('RoleName', 'RoleName', True)],
                "run": _query("iam", 'DeleteRolePermissionsBoundary', names=('RoleName',)),
            },
            {
                "id": 'put-user-permissions-boundary',
                "label": 'Put User Permissions Boundary',
                "cli": "aws iam put-user-permissions-boundary",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('PermissionsBoundary', 'PermissionsBoundary', True),
                ],
                "run": _query("iam", 'PutUserPermissionsBoundary', names=('UserName', 'PermissionsBoundary',)),
            },
            {
                "id": 'delete-user-permissions-boundary',
                "label": 'Delete User Permissions Boundary',
                "cli": "aws iam delete-user-permissions-boundary",
                
                "params": [field('UserName', 'UserName', True)],
                "run": _query("iam", 'DeleteUserPermissionsBoundary', names=('UserName',)),
            },
            {
                "id": 'attach-role-policy',
                "label": 'Attach Role Policy',
                "cli": "aws iam attach-role-policy",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PolicyArn', 'PolicyArn', True),
                ],
                "run": _query("iam", 'AttachRolePolicy', names=('RoleName', 'PolicyArn',)),
            },
            {
                "id": 'detach-role-policy',
                "label": 'Detach Role Policy',
                "cli": "aws iam detach-role-policy",
                'destructive': True,
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PolicyArn', 'PolicyArn', True),
                ],
                "run": _query("iam", 'DetachRolePolicy', names=('RoleName', 'PolicyArn',)),
            },
            {
                "id": 'put-role-policy',
                "label": 'Put Role Policy',
                "cli": "aws iam put-role-policy",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PolicyName', 'PolicyName', True),
                    field('PolicyDocument', 'PolicyDocument', True, kind="textarea"),
                ],
                "run": _query("iam", 'PutRolePolicy', names=('RoleName', 'PolicyName', 'PolicyDocument',)),
            },
            {
                "id": 'get-role-policy',
                "label": 'Get Role Policy',
                "cli": "aws iam get-role-policy",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PolicyName', 'PolicyName', True),
                ],
                "run": _query("iam", 'GetRolePolicy', names=('RoleName', 'PolicyName',)),
            },
            {
                "id": 'delete-role-policy',
                "label": 'Delete Role Policy',
                "cli": "aws iam delete-role-policy",
                'destructive': True,
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('PolicyName', 'PolicyName', True),
                ],
                "run": _query("iam", 'DeleteRolePolicy', names=('RoleName', 'PolicyName',)),
            },
            {
                "id": 'detach-user-policy',
                "label": 'Detach User Policy',
                "cli": "aws iam detach-user-policy",
                'destructive': True,
                "params": [
                    field('UserName', 'UserName', True),
                    field('PolicyArn', 'PolicyArn', True),
                ],
                "run": _query("iam", 'DetachUserPolicy', names=('UserName', 'PolicyArn',)),
            },
            {
                "id": 'put-user-policy',
                "label": 'Put User Policy',
                "cli": "aws iam put-user-policy",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('PolicyName', 'PolicyName', True),
                    field('PolicyDocument', 'PolicyDocument', True, kind="textarea"),
                ],
                "run": _query("iam", 'PutUserPolicy', names=('UserName', 'PolicyName', 'PolicyDocument',)),
            },
            {
                "id": 'get-user-policy',
                "label": 'Get User Policy',
                "cli": "aws iam get-user-policy",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('PolicyName', 'PolicyName', True),
                ],
                "run": _query("iam", 'GetUserPolicy', names=('UserName', 'PolicyName',)),
            },
            {
                "id": 'delete-user-policy',
                "label": 'Delete User Policy',
                "cli": "aws iam delete-user-policy",
                'destructive': True,
                "params": [
                    field('UserName', 'UserName', True),
                    field('PolicyName', 'PolicyName', True),
                ],
                "run": _query("iam", 'DeleteUserPolicy', names=('UserName', 'PolicyName',)),
            },
            {
                "id": 'tag-role',
                "label": 'Tag Role',
                "cli": "aws iam tag-role",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('Tags.member.1.Key', 'Tags member 1 Key', True),
                    field('Tags.member.1.Value', 'Tags member 1 Value', False),
                ],
                "run": _query("iam", 'TagRole', names=('RoleName', 'Tags.member.1.Key', 'Tags.member.1.Value',)),
            },
            {
                "id": 'untag-role',
                "label": 'Untag Role',
                "cli": "aws iam untag-role",
                
                "params": [
                    field('RoleName', 'RoleName', True),
                    field('TagKeys.member.1', 'TagKeys member 1', True),
                ],
                "run": _query("iam", 'UntagRole', names=('RoleName', 'TagKeys.member.1',)),
            },
            {
                "id": 'list-role-tags',
                "label": 'List Role Tags',
                "cli": "aws iam list-role-tags",
                
                "params": [field('RoleName', 'RoleName', True)],
                "run": _query("iam", 'ListRoleTags', names=('RoleName',)),
            },
            {
                "id": 'tag-user',
                "label": 'Tag User',
                "cli": "aws iam tag-user",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('Tags.member.1.Key', 'Tags member 1 Key', True),
                    field('Tags.member.1.Value', 'Tags member 1 Value', False),
                ],
                "run": _query("iam", 'TagUser', names=('UserName', 'Tags.member.1.Key', 'Tags.member.1.Value',)),
            },
            {
                "id": 'untag-user',
                "label": 'Untag User',
                "cli": "aws iam untag-user",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('TagKeys.member.1', 'TagKeys member 1', True),
                ],
                "run": _query("iam", 'UntagUser', names=('UserName', 'TagKeys.member.1',)),
            },
            {
                "id": 'list-user-tags',
                "label": 'List User Tags',
                "cli": "aws iam list-user-tags",
                
                "params": [field('UserName', 'UserName', True)],
                "run": _query("iam", 'ListUserTags', names=('UserName',)),
            },
            {
                "id": 'tag-policy',
                "label": 'Tag Policy',
                "cli": "aws iam tag-policy",
                
                "params": [
                    field('PolicyArn', 'PolicyArn', True),
                    field('Tags.member.1.Key', 'Tags member 1 Key', True),
                    field('Tags.member.1.Value', 'Tags member 1 Value', False),
                ],
                "run": _query("iam", 'TagPolicy', names=('PolicyArn', 'Tags.member.1.Key', 'Tags.member.1.Value',)),
            },
            {
                "id": 'untag-policy',
                "label": 'Untag Policy',
                "cli": "aws iam untag-policy",
                
                "params": [
                    field('PolicyArn', 'PolicyArn', True),
                    field('TagKeys.member.1', 'TagKeys member 1', True),
                ],
                "run": _query("iam", 'UntagPolicy', names=('PolicyArn', 'TagKeys.member.1',)),
            },
            {
                "id": 'list-policy-tags',
                "label": 'List Policy Tags',
                "cli": "aws iam list-policy-tags",
                
                "params": [field('PolicyArn', 'PolicyArn', True)],
                "run": _query("iam", 'ListPolicyTags', names=('PolicyArn',)),
            },
            {
                "id": 'create-instance-profile',
                "label": 'Create Instance Profile',
                "cli": "aws iam create-instance-profile",
                
                "params": [
                    field('InstanceProfileName', 'InstanceProfileName', True),
                    field('Path', 'Path', False),
                ],
                "run": _query("iam", 'CreateInstanceProfile', names=('InstanceProfileName', 'Path',)),
            },
            {
                "id": 'get-instance-profile',
                "label": 'Get Instance Profile',
                "cli": "aws iam get-instance-profile",
                
                "params": [field('InstanceProfileName', 'InstanceProfileName', True)],
                "run": _query("iam", 'GetInstanceProfile', names=('InstanceProfileName',)),
            },
            {
                "id": 'delete-instance-profile',
                "label": 'Delete Instance Profile',
                "cli": "aws iam delete-instance-profile",
                'destructive': True,
                "params": [field('InstanceProfileName', 'InstanceProfileName', True)],
                "run": _query("iam", 'DeleteInstanceProfile', names=('InstanceProfileName',)),
            },
            {
                "id": 'list-instance-profiles',
                "label": 'List Instance Profiles',
                "cli": "aws iam list-instance-profiles",
                
                "params": [field('PathPrefix', 'PathPrefix', False)],
                "run": _query("iam", 'ListInstanceProfiles', names=('PathPrefix',)),
            },
            {
                "id": 'add-role-to-instance-profile',
                "label": 'Add Role To Instance Profile',
                "cli": "aws iam add-role-to-instance-profile",
                
                "params": [
                    field('InstanceProfileName', 'InstanceProfileName', True),
                    field('RoleName', 'RoleName', True),
                ],
                "run": _query("iam", 'AddRoleToInstanceProfile', names=('InstanceProfileName', 'RoleName',)),
            },
            {
                "id": 'remove-role-from-instance-profile',
                "label": 'Remove Role From Instance Profile',
                "cli": "aws iam remove-role-from-instance-profile",
                'destructive': True,
                "params": [
                    field('InstanceProfileName', 'InstanceProfileName', True),
                    field('RoleName', 'RoleName', True),
                ],
                "run": _query("iam", 'RemoveRoleFromInstanceProfile', names=('InstanceProfileName', 'RoleName',)),
            },
            {
                "id": 'list-instance-profiles-for-role',
                "label": 'List Instance Profiles For Role',
                "cli": "aws iam list-instance-profiles-for-role",
                
                "params": [field('RoleName', 'RoleName', True)],
                "run": _query("iam", 'ListInstanceProfilesForRole', names=('RoleName',)),
            },
            {
                "id": 'tag-instance-profile',
                "label": 'Tag Instance Profile',
                "cli": "aws iam tag-instance-profile",
                
                "params": [
                    field('InstanceProfileName', 'InstanceProfileName', True),
                    field('Tags.member.1.Key', 'Tags member 1 Key', True),
                    field('Tags.member.1.Value', 'Tags member 1 Value', False),
                ],
                "run": _query("iam", 'TagInstanceProfile', names=('InstanceProfileName', 'Tags.member.1.Key', 'Tags.member.1.Value',)),
            },
            {
                "id": 'untag-instance-profile',
                "label": 'Untag Instance Profile',
                "cli": "aws iam untag-instance-profile",
                
                "params": [
                    field('InstanceProfileName', 'InstanceProfileName', True),
                    field('TagKeys.member.1', 'TagKeys member 1', True),
                ],
                "run": _query("iam", 'UntagInstanceProfile', names=('InstanceProfileName', 'TagKeys.member.1',)),
            },
            {
                "id": 'list-instance-profile-tags',
                "label": 'List Instance Profile Tags',
                "cli": "aws iam list-instance-profile-tags",
                
                "params": [field('InstanceProfileName', 'InstanceProfileName', True)],
                "run": _query("iam", 'ListInstanceProfileTags', names=('InstanceProfileName',)),
            },
            {
                "id": 'create-service-linked-role',
                "label": 'Create Service Linked Role',
                "cli": "aws iam create-service-linked-role",
                
                "params": [
                    field('AWSServiceName', 'AWSServiceName', True),
                    field('CustomSuffix', 'CustomSuffix', False),
                    field('Description', 'Description', False),
                ],
                "run": _query("iam", 'CreateServiceLinkedRole', names=('AWSServiceName', 'CustomSuffix', 'Description',)),
            },
            {
                "id": 'delete-service-linked-role',
                "label": 'Delete Service Linked Role',
                "cli": "aws iam delete-service-linked-role",
                'destructive': True,
                "params": [field('RoleName', 'RoleName', True)],
                "run": _query("iam", 'DeleteServiceLinkedRole', names=('RoleName',)),
            },
            {
                "id": 'get-service-linked-role-deletion-status',
                "label": 'Get Service Linked Role Deletion Status',
                "cli": "aws iam get-service-linked-role-deletion-status",
                
                "params": [field('DeletionTaskId', 'DeletionTaskId', True)],
                "run": _query("iam", 'GetServiceLinkedRoleDeletionStatus', names=('DeletionTaskId',)),
            },
            {
                "id": 'update-access-key',
                "label": 'Update Access Key',
                "cli": "aws iam update-access-key",
                
                "params": [
                    field('AccessKeyId', 'AccessKeyId', True),
                    field('Status', 'Status', True),
                    field('UserName', 'UserName', False),
                ],
                "run": _query("iam", 'UpdateAccessKey', names=('AccessKeyId', 'Status', 'UserName',)),
            },
            {
                "id": 'delete-access-key',
                "label": 'Delete Access Key',
                "cli": "aws iam delete-access-key",
                'destructive': True,
                "params": [field('AccessKeyId', 'AccessKeyId', True)],
                "run": _query("iam", 'DeleteAccessKey', names=('AccessKeyId',)),
            },
            {
                "id": 'get-access-key-last-used',
                "label": 'Get Access Key Last Used',
                "cli": "aws iam get-access-key-last-used",
                
                "params": [field('AccessKeyId', 'AccessKeyId', True)],
                "run": _query("iam", 'GetAccessKeyLastUsed', names=('AccessKeyId',)),
            },
            {
                "id": 'deactivate-m-f-a-device',
                "label": 'Deactivate M F A Device',
                "cli": "aws iam deactivate-m-f-a-device",
                'destructive': True,
                "params": [
                    field('UserName', 'UserName', True),
                    field('SerialNumber', 'SerialNumber', True),
                ],
                "run": _query("iam", 'DeactivateMFADevice', names=('UserName', 'SerialNumber',)),
            },

            {
                "id": 'delete-virtual-m-f-a-device',
                "label": 'Delete Virtual M F A Device',
                "cli": "aws iam delete-virtual-m-f-a-device",
                'destructive': True,
                "params": [field('SerialNumber', 'SerialNumber', True)],
                "run": _query("iam", 'DeleteVirtualMFADevice', names=('SerialNumber',)),
            },
            {
                "id": 'list-virtual-m-f-a-devices',
                "label": 'List Virtual M F A Devices',
                "cli": "aws iam list-virtual-m-f-a-devices",
                
                "params": [field('AssignmentStatus', 'AssignmentStatus', False)],
                "run": _query("iam", 'ListVirtualMFADevices', names=('AssignmentStatus',)),
            },

            {
                "id": 'get-account-authorization-details',
                "label": 'Get Account Authorization Details',
                "cli": "aws iam get-account-authorization-details",
                
                "params": [field('Filter.member.1', 'Filter member 1', False)],
                "run": _query("iam", 'GetAccountAuthorizationDetails', names=('Filter.member.1',)),
            },
            {
                "id": 'generate-service-last-accessed-details',
                "label": 'Generate Service Last Accessed Details',
                "cli": "aws iam generate-service-last-accessed-details",
                
                "params": [field('Arn', 'Arn', True)],
                "run": _query("iam", 'GenerateServiceLastAccessedDetails', names=('Arn',)),
            },
            {
                "id": 'get-service-last-accessed-details',
                "label": 'Get Service Last Accessed Details',
                "cli": "aws iam get-service-last-accessed-details",
                
                "params": [field('JobId', 'JobId', True)],
                "run": _query("iam", 'GetServiceLastAccessedDetails', names=('JobId',)),
            },
            {
                "id": 'create-service-specific-credential',
                "label": 'Create Service Specific Credential',
                "cli": "aws iam create-service-specific-credential",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('ServiceName', 'ServiceName', True),
                ],
                "run": _query("iam", 'CreateServiceSpecificCredential', names=('UserName', 'ServiceName',)),
            },
            {
                "id": 'list-service-specific-credentials',
                "label": 'List Service Specific Credentials',
                "cli": "aws iam list-service-specific-credentials",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('ServiceName', 'ServiceName', False),
                ],
                "run": _query("iam", 'ListServiceSpecificCredentials', names=('UserName', 'ServiceName',)),
            },
            {
                "id": 'update-service-specific-credential',
                "label": 'Update Service Specific Credential',
                "cli": "aws iam update-service-specific-credential",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('ServiceSpecificCredentialId', 'ServiceSpecificCredentialId', True),
                    field('Status', 'Status', True),
                ],
                "run": _query("iam", 'UpdateServiceSpecificCredential', names=('UserName', 'ServiceSpecificCredentialId', 'Status',)),
            },
            {
                "id": 'reset-service-specific-credential',
                "label": 'Reset Service Specific Credential',
                "cli": "aws iam reset-service-specific-credential",
                
                "params": [
                    field('UserName', 'UserName', True),
                    field('ServiceSpecificCredentialId', 'ServiceSpecificCredentialId', True),
                ],
                "run": _query("iam", 'ResetServiceSpecificCredential', names=('UserName', 'ServiceSpecificCredentialId',)),
            },
            {
                "id": 'delete-service-specific-credential',
                "label": 'Delete Service Specific Credential',
                "cli": "aws iam delete-service-specific-credential",
                'destructive': True,
                "params": [
                    field('UserName', 'UserName', True),
                    field('ServiceSpecificCredentialId', 'ServiceSpecificCredentialId', True),
                ],
                "run": _query("iam", 'DeleteServiceSpecificCredential', names=('UserName', 'ServiceSpecificCredentialId',)),
            },
            {
                "id": 'upload-server-certificate',
                "label": 'Upload Server Certificate',
                "cli": "aws iam upload-server-certificate",
                
                "params": [
                    field('ServerCertificateName', 'ServerCertificateName', True),
                    field('CertificateBody', 'CertificateBody', True, kind="textarea"),
                    field('PrivateKey', 'PrivateKey', True, kind="textarea"),
                    field('CertificateChain', 'CertificateChain', False, kind="textarea"),
                    field('Path', 'Path', False),
                ],
                "run": _query("iam", 'UploadServerCertificate', names=('ServerCertificateName', 'CertificateBody', 'PrivateKey', 'CertificateChain', 'Path',)),
            },
            {
                "id": 'list-server-certificates',
                "label": 'List Server Certificates',
                "cli": "aws iam list-server-certificates",
                
                "params": [field('PathPrefix', 'PathPrefix', False)],
                "run": _query("iam", 'ListServerCertificates', names=('PathPrefix',)),
            },
            {
                "id": 'get-server-certificate',
                "label": 'Get Server Certificate',
                "cli": "aws iam get-server-certificate",
                
                "params": [field('ServerCertificateName', 'ServerCertificateName', True)],
                "run": _query("iam", 'GetServerCertificate', names=('ServerCertificateName',)),
            },
            {
                "id": 'update-server-certificate',
                "label": 'Update Server Certificate',
                "cli": "aws iam update-server-certificate",
                
                "params": [
                    field('ServerCertificateName', 'ServerCertificateName', True),
                    field('NewServerCertificateName', 'NewServerCertificateName', False),
                    field('NewPath', 'NewPath', False),
                ],
                "run": _query("iam", 'UpdateServerCertificate', names=('ServerCertificateName', 'NewServerCertificateName', 'NewPath',)),
            },
            {
                "id": 'delete-server-certificate',
                "label": 'Delete Server Certificate',
                "cli": "aws iam delete-server-certificate",
                'destructive': True,
                "params": [field('ServerCertificateName', 'ServerCertificateName', True)],
                "run": _query("iam", 'DeleteServerCertificate', names=('ServerCertificateName',)),
            },
            {
                "id": 'list-server-certificate-tags',
                "label": 'List Server Certificate Tags',
                "cli": "aws iam list-server-certificate-tags",
                
                "params": [field('ServerCertificateName', 'ServerCertificateName', True)],
                "run": _query("iam", 'ListServerCertificateTags', names=('ServerCertificateName',)),
            },
            {
                "id": 'create-policy-version',
                "label": 'Create Policy Version',
                "cli": "aws iam create-policy-version",
                
                "params": [
                    field('PolicyArn', 'PolicyArn', True),
                    field('PolicyDocument', 'PolicyDocument', True, kind="textarea"),
                    field('SetAsDefault', 'SetAsDefault', False),
                ],
                "run": _query("iam", 'CreatePolicyVersion', names=('PolicyArn', 'PolicyDocument', 'SetAsDefault',)),
            },
            {
                "id": 'get-policy-version',
                "label": 'Get Policy Version',
                "cli": "aws iam get-policy-version",
                
                "params": [
                    field('PolicyArn', 'PolicyArn', True),
                    field('VersionId', 'VersionId', True),
                ],
                "run": _query("iam", 'GetPolicyVersion', names=('PolicyArn', 'VersionId',)),
            },
            {
                "id": 'delete-policy-version',
                "label": 'Delete Policy Version',
                "cli": "aws iam delete-policy-version",
                'destructive': True,
                "params": [
                    field('PolicyArn', 'PolicyArn', True),
                    field('VersionId', 'VersionId', True),
                ],
                "run": _query("iam", 'DeletePolicyVersion', names=('PolicyArn', 'VersionId',)),
            },
            {
                "id": 'list-entities-for-policy',
                "label": 'List Entities For Policy',
                "cli": "aws iam list-entities-for-policy",
                
                "params": [
                    field('PolicyArn', 'PolicyArn', True),
                    field('EntityFilter', 'EntityFilter', False),
                ],
                "run": _query("iam", 'ListEntitiesForPolicy', names=('PolicyArn', 'EntityFilter',)),
            },
            {
                "id": 'update-s-a-m-l-provider',
                "label": 'Update S A M L Provider',
                "cli": "aws iam update-s-a-m-l-provider",
                
                "params": [
                    field('SAMLProviderArn', 'SAMLProviderArn', True),
                    field('SAMLMetadataDocument', 'SAMLMetadataDocument', True, kind="textarea"),
                    field('AssertionEncryptionMode', 'AssertionEncryptionMode', False),
                ],
                "run": _query("iam", 'UpdateSAMLProvider', names=('SAMLProviderArn', 'SAMLMetadataDocument', 'AssertionEncryptionMode',)),
            },
        ],
    },
    "lambda": {
        "description": "Functions, versions, aliases, layers, event sources, URLs and concurrency.",
        "operations": [
            {
                "id": "list-functions",
                "label": "List functions",
                "cli": "aws lambda list-functions",
                "params": [],
                "run": _rest("lambda", "GET", "/2015-03-31/functions/"),
            },
            {
                "id": "get-function",
                "label": "Get function",
                "cli": "aws lambda get-function --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _rest("lambda", "GET", "/2015-03-31/functions/{FunctionName}"),
            },
            {
                "id": "get-configuration",
                "label": "Get configuration",
                "cli": "aws lambda get-function-configuration --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _rest(
                    "lambda", "GET", "/2015-03-31/functions/{FunctionName}/configuration"
                ),
            },
            {
                "id": "invoke-function",
                "label": "Invoke function",
                "cli": "aws lambda invoke --function-name <name> --payload '<json>' out.json",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Payload", "Payload (JSON)", False, kind="textarea", default="{}"),
                    field("InvocationType", "Invocation type", False, default="RequestResponse"),
                ],
                "run": _lambda_invoke,
            },
            {
                "id": "delete-function",
                "label": "Delete function",
                "cli": "aws lambda delete-function --function-name <name>",
                "destructive": True,
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier"),
                ],
                "run": _lambda_rest(
                    "DELETE",
                    "/2015-03-31/functions/{FunctionName}",
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "list-versions",
                "label": "List versions",
                "cli": "aws lambda list-versions-by-function --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/functions/{FunctionName}/versions"
                ),
            },
            {
                "id": "publish-version",
                "label": "Publish version",
                "cli": "aws lambda publish-version --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Description", "Description"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2015-03-31/functions/{FunctionName}/versions",
                    names=("Description",),
                ),
            },
            {
                "id": "list-aliases",
                "label": "List aliases",
                "cli": "aws lambda list-aliases --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/functions/{FunctionName}/aliases"
                ),
            },
            {
                "id": "create-alias",
                "label": "Create alias",
                "cli": "aws lambda create-alias --function-name <name> --name <alias> --function-version <n>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Name", "Alias name", True),
                    field("FunctionVersion", "Version", False, default="$LATEST"),
                    field("Description", "Description"),
                ],
                "run": _lambda_rest(
                    "POST", "/2015-03-31/functions/{FunctionName}/aliases", build=_lambda_alias
                ),
            },
            {
                "id": "update-alias",
                "label": "Update alias",
                "cli": "aws lambda update-alias --function-name <name> --name <alias> --function-version <n>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Name", "Alias name", True),
                    field("FunctionVersion", "Version", False, default="$LATEST"),
                    field("Description", "Description"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2015-03-31/functions/{FunctionName}/aliases/{Name}",
                    build=_lambda_alias,
                ),
            },
            {
                "id": "delete-alias",
                "label": "Delete alias",
                "cli": "aws lambda delete-alias --function-name <name> --name <alias>",
                "destructive": True,
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Name", "Alias name", True),
                ],
                "run": _lambda_rest(
                    "DELETE", "/2015-03-31/functions/{FunctionName}/aliases/{Name}"
                ),
            },
            {
                "id": "get-concurrency",
                "label": "Get concurrency",
                "cli": "aws lambda get-function-concurrency --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/functions/{FunctionName}/concurrency"
                ),
            },
            {
                "id": "put-concurrency",
                "label": "Set concurrency",
                "cli": "aws lambda put-function-concurrency --function-name <name> --reserved-concurrent-executions <n>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("ReservedConcurrentExecutions", "Reserved executions", True, kind="number"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2015-03-31/functions/{FunctionName}/concurrency",
                    build=_lambda_concurrency,
                ),
            },
            {
                "id": "delete-concurrency",
                "label": "Remove concurrency",
                "cli": "aws lambda delete-function-concurrency --function-name <name>",
                "destructive": True,
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "DELETE", "/2015-03-31/functions/{FunctionName}/concurrency"
                ),
            },
            {
                "id": "get-function-url",
                "label": "Get function URL",
                "cli": "aws lambda get-function-url-config --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest("GET", "/2021-10-31/functions/{FunctionName}/url"),
            },
            {
                "id": "create-function-url",
                "label": "Create function URL",
                "cli": "aws lambda create-function-url-config --function-name <name> --auth-type NONE",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("AuthType", "Auth type", False, default="NONE"),
                    field("InvokeMode", "Invoke mode", False, default="BUFFERED"),
                ],
                "run": _lambda_rest(
                    "POST", "/2021-10-31/functions/{FunctionName}/url", build=_lambda_url
                ),
            },
            {
                "id": "update-function-url",
                "label": "Update function URL",
                "cli": "aws lambda update-function-url-config --function-name <name> --auth-type AWS_IAM",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("AuthType", "Auth type", False, default="AWS_IAM"),
                    field("InvokeMode", "Invoke mode", False, default="BUFFERED"),
                ],
                "run": _lambda_rest(
                    "PUT", "/2021-10-31/functions/{FunctionName}/url", build=_lambda_url
                ),
            },
            {
                "id": "delete-function-url",
                "label": "Delete function URL",
                "cli": "aws lambda delete-function-url-config --function-name <name>",
                "destructive": True,
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest("DELETE", "/2021-10-31/functions/{FunctionName}/url"),
            },
            {
                "id": "get-policy",
                "label": "Get resource policy",
                "cli": "aws lambda get-policy --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest("GET", "/2015-03-31/functions/{FunctionName}/policy"),
            },
            {
                "id": "add-permission",
                "label": "Add permission",
                "cli": "aws lambda add-permission --function-name <name> --statement-id <id> --action lambda:InvokeFunction --principal <p>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("StatementId", "Statement ID", True),
                    field("Action", "Action", False, default="lambda:InvokeFunction"),
                    field("Principal", "Principal", False, default="*"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2015-03-31/functions/{FunctionName}/policy",
                    build=_lambda_permission,
                ),
            },
            {
                "id": "remove-permission",
                "label": "Remove permission",
                "cli": "aws lambda remove-permission --function-name <name> --statement-id <id>",
                "destructive": True,
                "params": [
                    field("FunctionName", "Function name", True),
                    field("StatementId", "Statement ID", True),
                ],
                "run": _lambda_rest(
                    "DELETE", "/2015-03-31/functions/{FunctionName}/policy/{StatementId}"
                ),
            },
            {
                "id": "list-tags",
                "label": "List tags",
                "cli": "aws lambda list-tags --resource <arn>",
                "params": [field("Resource", "Function ARN", True)],
                "run": _lambda_rest("GET", "/2015-03-31/tags/{Resource}"),
            },
            {
                "id": "tag-resource",
                "label": "Add tags",
                "cli": "aws lambda tag-resource --resource <arn> --tags Key=value",
                "params": [
                    field("Resource", "Function ARN", True),
                    field("Tags", "Tags", True, placeholder="team=ops, env=lab"),
                ],
                "run": _lambda_rest(
                    "POST", "/2015-03-31/tags/{Resource}", build=_lambda_tags
                ),
            },
            {
                "id": "untag-resource",
                "label": "Remove tags",
                "cli": "aws lambda untag-resource --resource <arn> --tag-keys <key>",
                "destructive": True,
                "params": [
                    field("Resource", "Function ARN", True),
                    field("TagKeys", "Tag keys (comma-separated)", True),
                ],
                "run": _lambda_rest(
                    "DELETE",
                    "/2015-03-31/tags/{Resource}",
                    query=_lambda_tag_query,
                ),
            },
            {
                "id": "list-event-source-mappings",
                "label": "List event sources",
                "cli": "aws lambda list-event-source-mappings --function-name <name>",
                "params": [field("FunctionName", "Function name")],
                "run": _lambda_rest(
                    "GET",
                    "/2015-03-31/event-source-mappings/",
                    query=_lambda_esm_query,
                ),
            },
            {
                "id": "create-event-source-mapping",
                "label": "Create event source",
                "cli": "aws lambda create-event-source-mapping --function-name <name> --event-source-arn <arn>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("EventSourceArn", "Event source ARN", True),
                    field("BatchSize", "Batch size", False, kind="number"),
                ],
                "run": _lambda_rest(
                    "POST", "/2015-03-31/event-source-mappings/", build=_lambda_esm
                ),
            },
            {
                "id": "delete-event-source-mapping",
                "label": "Delete event source",
                "cli": "aws lambda delete-event-source-mapping --uuid <uuid>",
                "destructive": True,
                "params": [field("UUID", "Mapping UUID", True)],
                "run": _lambda_rest(
                    "DELETE", "/2015-03-31/event-source-mappings/{UUID}"
                ),
            },
            {
                "id": "list-layers",
                "label": "List layers",
                "cli": "aws lambda list-layers",
                "params": [],
                "run": _lambda_rest("GET", "/2015-03-31/layers"),
            },
            {
                "id": "list-layer-versions",
                "label": "List layer versions",
                "cli": "aws lambda list-layer-versions --layer-name <name>",
                "params": [field("LayerName", "Layer name", True)],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/layers/{LayerName}/versions"
                ),
            },
            {
                "id": "publish-layer-version",
                "label": "Publish layer version",
                "cli": "aws lambda publish-layer-version --layer-name <name> --zip-file fileb://layer.zip",
                "params": [
                    field("LayerName", "Layer name", True),
                    field("ZipFile", "Zip file (base64)", True, kind="textarea"),
                    field("Description", "Description"),
                    field("CompatibleRuntimes", "Compatible runtimes (comma-separated)"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2015-03-31/layers/{LayerName}/versions",
                    build=_lambda_layer,
                ),
            },
            {
                "id": "get-code-signing-config",
                "label": "Code signing config",
                "cli": "aws lambda get-function-code-signing-config --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/functions/{FunctionName}/code-signing-config"
                ),
            },
            {
                "id": "create-function",
                "label": "Create function",
                "cli": "aws lambda create-function --function-name <name> --runtime <runtime> --role <arn> --handler <handler> --zip-file fileb://code.zip",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Role", "Execution role ARN", True),
                    field("Runtime", "Runtime", False, placeholder="python3.12"),
                    field("Handler", "Handler", False, placeholder="index.handler"),
                    field("ZipFile", "Code zip (base64)", False, kind="textarea"),
                    field("ImageUri", "Container image URI", False),
                    field("Description", "Description"),
                    field("MemorySize", "Memory (MB)", False, kind="number"),
                    field("Timeout", "Timeout (seconds)", False, kind="number"),
                    field("Architectures", "Architectures (comma-separated)"),
                    field("Environment", "Environment variables", False, placeholder="KEY=value, OTHER=value"),
                    field("Durable", "Durable execution", False, kind="checkbox"),
                    field("ExecutionTimeout", "Durable execution timeout", False, kind="number"),
                ],
                "run": _lambda_rest("POST", "/2015-03-31/functions", build=_lambda_create),
            },
            {
                "id": "update-function-code",
                "label": "Update function code",
                "cli": "aws lambda update-function-code --function-name <name> --zip-file fileb://code.zip",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("ZipFile", "Code zip (base64)", False, kind="textarea"),
                    field("ImageUri", "Container image URI", False),
                    field("Architectures", "Architectures (comma-separated)"),
                    field("Publish", "Publish a version", False, kind="checkbox"),
                ],
                "run": _lambda_rest(
                    "PUT", "/2015-03-31/functions/{FunctionName}/code", build=_lambda_update_code
                ),
            },
            {
                "id": "update-function-configuration",
                "label": "Update function configuration",
                "cli": "aws lambda update-function-configuration --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Description", "Description"),
                    field("Runtime", "Runtime"),
                    field("Handler", "Handler"),
                    field("Role", "Execution role ARN"),
                    field("MemorySize", "Memory (MB)", False, kind="number"),
                    field("Timeout", "Timeout (seconds)", False, kind="number"),
                    field("EphemeralStorageSize", "Ephemeral storage (MB)", False, kind="number"),
                    field("Environment", "Environment variables", False, placeholder="KEY=value, OTHER=value"),
                    field("TracingMode", "X-Ray tracing mode", False, placeholder="PassThrough or Active"),
                    field("LogFormat", "Log format", False, placeholder="Text or JSON"),
                    field("LogGroup", "Log group"),
                    field("SubnetIds", "Subnet IDs (comma-separated)"),
                    field("SecurityGroupIds", "Security group IDs (comma-separated)"),
                    field("Layers", "Layer ARNs (comma-separated)"),
                    field("Durable", "Durable execution", False, kind="checkbox"),
                    field("ExecutionTimeout", "Durable execution timeout", False, kind="number"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2015-03-31/functions/{FunctionName}/configuration",
                    build=_lambda_update_configuration,
                ),
            },
            {
                "id": "get-alias",
                "label": "Get alias",
                "cli": "aws lambda get-alias --function-name <name> --name <alias>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Name", "Alias name", True),
                ],
                "run": _lambda_rest("GET", "/2015-03-31/functions/{FunctionName}/aliases/{Name}"),
            },
            {
                "id": "get-event-source-mapping",
                "label": "Get event source mapping",
                "cli": "aws lambda get-event-source-mapping --uuid <uuid>",
                "params": [field("UUID", "Mapping UUID", True)],
                "run": _lambda_rest("GET", "/2015-03-31/event-source-mappings/{UUID}"),
            },
            {
                "id": "update-event-source-mapping",
                "label": "Update event source mapping",
                "cli": "aws lambda update-event-source-mapping --uuid <uuid>",
                "params": [
                    field("UUID", "Mapping UUID", True),
                    field("BatchSize", "Batch size", False, kind="number"),
                    field("MaximumBatchingWindowInSeconds", "Batching window (seconds)", False, kind="number"),
                    field("Enabled", "Enabled", False, kind="checkbox"),
                    field("MaximumRetryAttempts", "Maximum retry attempts", False, kind="number"),
                    field("MaximumRecordAgeInSeconds", "Maximum record age (seconds)", False, kind="number"),
                    field("ParallelizationFactor", "Parallelization factor", False, kind="number"),
                    field("FilterCriteria", "Filter criteria (JSON)", False, kind="textarea"),
                ],
                "run": _lambda_rest(
                    "PUT", "/2015-03-31/event-source-mappings/{UUID}", build=_lambda_esm_update
                ),
            },
            {
                "id": "list-function-urls",
                "label": "List function URL configs",
                "cli": "aws lambda list-function-url-configs --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest("GET", "/2015-03-31/functions/{FunctionName}/urls"),
            },
            {
                "id": "put-event-invoke-config",
                "label": "Put event invoke config",
                "cli": "aws lambda put-function-event-invoke-config --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier", False, default="$LATEST"),
                    field("MaximumRetryAttempts", "Maximum retry attempts", False, kind="number"),
                    field("MaximumEventAgeInSeconds", "Maximum event age (seconds)", False, kind="number"),
                    field("OnSuccessDestination", "On success destination ARN"),
                    field("OnFailureDestination", "On failure destination ARN"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2019-09-25/functions/{FunctionName}/event-invoke-config",
                    build=_lambda_event_invoke,
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "get-event-invoke-config",
                "label": "Get event invoke config",
                "cli": "aws lambda get-function-event-invoke-config --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier"),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2019-09-25/functions/{FunctionName}/event-invoke-config",
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "update-event-invoke-config",
                "label": "Update event invoke config",
                "cli": "aws lambda update-function-event-invoke-config --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier"),
                    field("MaximumRetryAttempts", "Maximum retry attempts", False, kind="number"),
                    field("MaximumEventAgeInSeconds", "Maximum event age (seconds)", False, kind="number"),
                    field("OnSuccessDestination", "On success destination ARN"),
                    field("OnFailureDestination", "On failure destination ARN"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2019-09-25/functions/{FunctionName}/event-invoke-config",
                    build=_lambda_event_invoke,
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "delete-event-invoke-config",
                "label": "Delete event invoke config",
                "cli": "aws lambda delete-function-event-invoke-config --function-name <name>",
                "destructive": True,
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier"),
                ],
                "run": _lambda_rest(
                    "DELETE",
                    "/2019-09-25/functions/{FunctionName}/event-invoke-config",
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "list-event-invoke-configs",
                "label": "List event invoke configs",
                "cli": "aws lambda list-function-event-invoke-configs --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Marker", "Marker"),
                    field("MaxItems", "Max items", False, kind="number"),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2019-09-25/functions/{FunctionName}/event-invoke-config/list",
                    query=lambda p: _lambda_query(p, ("Marker", "MaxItems")),
                ),
            },
            {
                "id": "get-layer-version",
                "label": "Get layer version",
                "cli": "aws lambda get-layer-version --layer-name <name> --version-number <n>",
                "params": [
                    field("LayerName", "Layer name", True),
                    field("VersionNumber", "Version number", True),
                ],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/layers/{LayerName}/versions/{VersionNumber}"
                ),
            },
            {
                "id": "get-layer-version-by-arn",
                "label": "Get layer version by ARN",
                "cli": "aws lambda get-layer-version-by-arn --arn <layer-version-arn>",
                "params": [field("Arn", "Layer version ARN", True)],
                "run": _lambda_rest(
                    "GET", "/2015-03-31/layers", query=_lambda_layer_by_arn_query
                ),
            },
            {
                "id": "delete-layer-version",
                "label": "Delete layer version",
                "cli": "aws lambda delete-layer-version --layer-name <name> --version-number <n>",
                "destructive": True,
                "params": [
                    field("LayerName", "Layer name", True),
                    field("VersionNumber", "Version number", True),
                ],
                "run": _lambda_rest(
                    "DELETE", "/2015-03-31/layers/{LayerName}/versions/{VersionNumber}"
                ),
            },
            {
                "id": "add-layer-version-permission",
                "label": "Add layer version permission",
                "cli": "aws lambda add-layer-version-permission --layer-name <name> --version-number <n> --statement-id <id> --action lambda:GetLayerVersion --principal <p>",
                "params": [
                    field("LayerName", "Layer name", True),
                    field("VersionNumber", "Version number", True),
                    field("StatementId", "Statement ID", True),
                    field("Action", "Action", False, default="lambda:GetLayerVersion"),
                    field("Principal", "Principal", True, default="*"),
                    field("OrganizationId", "Organization ID"),
                    field("RevisionId", "Revision ID"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2015-03-31/layers/{LayerName}/versions/{VersionNumber}/policy",
                    build=_lambda_layer_permission,
                    query=_lambda_revision_query,
                ),
            },
            {
                "id": "remove-layer-version-permission",
                "label": "Remove layer version permission",
                "cli": "aws lambda remove-layer-version-permission --layer-name <name> --version-number <n> --statement-id <id>",
                "destructive": True,
                "params": [
                    field("LayerName", "Layer name", True),
                    field("VersionNumber", "Version number", True),
                    field("StatementId", "Statement ID", True),
                    field("RevisionId", "Revision ID"),
                ],
                "run": _lambda_rest(
                    "DELETE",
                    "/2015-03-31/layers/{LayerName}/versions/{VersionNumber}/policy/{StatementId}",
                    query=_lambda_revision_query,
                ),
            },
            {
                "id": "get-layer-version-policy",
                "label": "Get layer version policy",
                "cli": "aws lambda get-layer-version-policy --layer-name <name> --version-number <n>",
                "params": [
                    field("LayerName", "Layer name", True),
                    field("VersionNumber", "Version number", True),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2015-03-31/layers/{LayerName}/versions/{VersionNumber}/policy",
                ),
            },
            {
                "id": "checkpoint-durable-execution",
                "label": "Checkpoint durable execution",
                "cli": "aws lambda checkpoint-durable-execution --durable-execution-arn <arn> --checkpoint-token <token>",
                "params": [
                    field("DurableExecutionArn", "Durable execution ARN", True),
                    field("CheckpointToken", "Checkpoint token", True),
                    field("Updates", "Operation updates (JSON array)", False, kind="textarea", default="[]"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2025-12-01/durable-executions/{DurableExecutionArn}/checkpoint",
                    build=_lambda_checkpoint,
                ),
            },
            {
                "id": "get-durable-execution",
                "label": "Get durable execution",
                "cli": "aws lambda get-durable-execution --durable-execution-arn <arn>",
                "params": [field("DurableExecutionArn", "Durable execution ARN", True)],
                "run": _lambda_rest(
                    "GET", "/2025-12-01/durable-executions/{DurableExecutionArn}"
                ),
            },
            {
                "id": "get-durable-execution-state",
                "label": "Get durable execution state",
                "cli": "aws lambda get-durable-execution-state --durable-execution-arn <arn> --checkpoint-token <token>",
                "params": [
                    field("DurableExecutionArn", "Durable execution ARN", True),
                    field("CheckpointToken", "Checkpoint token", True),
                    field("Marker", "Marker"),
                    field("MaxItems", "Max items", False, kind="number"),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2025-12-01/durable-executions/{DurableExecutionArn}/state",
                    query=_lambda_durable_state_query,
                ),
            },
            {
                "id": "get-durable-execution-history",
                "label": "Get durable execution history",
                "cli": "aws lambda get-durable-execution-history --durable-execution-arn <arn>",
                "params": [
                    field("DurableExecutionArn", "Durable execution ARN", True),
                    field("IncludeExecutionData", "Include execution data", False, kind="checkbox"),
                    field("Marker", "Marker"),
                    field("MaxItems", "Max items", False, kind="number"),
                    field("ReverseOrder", "Reverse order", False, kind="checkbox"),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2025-12-01/durable-executions/{DurableExecutionArn}/history",
                    query=_lambda_durable_history_query,
                ),
            },
            {
                "id": "list-durable-executions",
                "label": "List durable executions",
                "cli": "aws lambda list-durable-executions-by-function --function-name <name>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier", False, default="$LATEST"),
                    field("Status", "Status"),
                    field("DurableExecutionName", "Durable execution name"),
                    field("StartedAfter", "Started after"),
                    field("StartedBefore", "Started before"),
                    field("ReverseOrder", "Reverse order", False, kind="checkbox"),
                    field("Marker", "Marker"),
                    field("MaxItems", "Max items", False, kind="number"),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2025-12-01/functions/{FunctionName}/durable-executions",
                    query=_lambda_durable_list_query,
                ),
            },
            {
                "id": "stop-durable-execution",
                "label": "Stop durable execution",
                "cli": "aws lambda stop-durable-execution --durable-execution-arn <arn>",
                "destructive": True,
                "params": [
                    field("DurableExecutionArn", "Durable execution ARN", True),
                    field("ErrorType", "Error type"),
                    field("ErrorMessage", "Error message"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2025-12-01/durable-executions/{DurableExecutionArn}/stop",
                    build=_lambda_durable_stop,
                ),
            },
            {
                "id": "send-durable-callback-success",
                "label": "Send durable callback success",
                "cli": "aws lambda send-durable-execution-callback-success --callback-id <id>",
                "params": [
                    field("CallbackId", "Callback ID", True),
                    field("Result", "Result", False, kind="textarea"),
                ],
                "run": _lambda_callback_success,
            },
            {
                "id": "send-durable-callback-failure",
                "label": "Send durable callback failure",
                "cli": "aws lambda send-durable-execution-callback-failure --callback-id <id>",
                "params": [
                    field("CallbackId", "Callback ID", True),
                    field("ErrorType", "Error type"),
                    field("ErrorMessage", "Error message"),
                    field("ErrorData", "Error data"),
                ],
                "run": _lambda_rest(
                    "POST",
                    "/2025-12-01/durable-execution-callbacks/{CallbackId}/fail",
                    build=_lambda_durable_callback_failure,
                ),
            },
            {
                "id": "send-durable-callback-heartbeat",
                "label": "Send durable callback heartbeat",
                "cli": "aws lambda send-durable-execution-callback-heartbeat --callback-id <id>",
                "params": [field("CallbackId", "Callback ID", True)],
                "run": _lambda_rest(
                    "POST",
                    "/2025-12-01/durable-execution-callbacks/{CallbackId}/heartbeat",
                ),
            },
            {
                "id": "get-account-settings",
                "label": "Get account settings",
                "cli": "aws lambda get-account-settings",
                "params": [],
                "run": _rest("lambda", "GET", "/2016-08-19/account-settings"),
            },
            {
                "id": "get-resource-policy",
                "label": "Get resource policy",
                "cli": "aws lambda get-resource-policy --resource-arn <arn>",
                "params": [field("ResourceArn", "Resource ARN", True)],
                "run": _rest("lambda", "GET", "/2026-07-09/resource-policy/{ResourceArn}"),
            },
            {
                "id": "put-resource-policy",
                "label": "Put resource policy",
                "cli": "aws lambda put-resource-policy --resource-arn <arn> --policy <json>",
                "params": [
                    field("ResourceArn", "Resource ARN", True),
                    field("Policy", "Policy document (JSON)", True, kind="textarea"),
                    field("RevisionId", "Revision ID"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2026-07-09/resource-policy/{ResourceArn}",
                    build=_lambda_resource_policy,
                ),
            },
            {
                "id": "delete-resource-policy",
                "label": "Delete resource policy",
                "cli": "aws lambda delete-resource-policy --resource-arn <arn>",
                "destructive": True,
                "params": [
                    field("ResourceArn", "Resource ARN", True),
                    field("RevisionId", "Revision ID"),
                ],
                "run": _lambda_rest(
                    "DELETE",
                    "/2026-07-09/resource-policy/{ResourceArn}",
                    query=_lambda_revision_query,
                ),
            },
            {
                "id": "put-code-signing-config",
                "label": "Attach code signing config",
                "cli": "aws lambda put-function-code-signing-config --function-name <name> --code-signing-config-arn <arn>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("CodeSigningConfigArn", "Code signing config ARN", True),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2020-06-30/functions/{FunctionName}/code-signing-config",
                    build=_lambda_code_signing,
                ),
            },
            {
                "id": "delete-code-signing-config",
                "label": "Detach code signing config",
                "cli": "aws lambda delete-function-code-signing-config --function-name <name>",
                "destructive": True,
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "DELETE", "/2020-06-30/functions/{FunctionName}/code-signing-config"
                ),
            },
            {
                "id": "get-recursion-config",
                "label": "Get recursion config",
                "cli": "aws lambda get-function-recursion-config --function-name <name>",
                "params": [field("FunctionName", "Function name", True)],
                "run": _lambda_rest(
                    "GET", "/2024-08-31/functions/{FunctionName}/recursion-config"
                ),
            },
            {
                "id": "put-recursion-config",
                "label": "Put recursion config",
                "cli": "aws lambda put-function-recursion-config --function-name <name> --recursive-loop Terminate",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("RecursiveLoop", "Recursive loop", True, default="Terminate"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2024-08-31/functions/{FunctionName}/recursion-config",
                    build=_lambda_recursion,
                ),
            },
            {
                "id": "get-provisioned-concurrency",
                "label": "Get provisioned concurrency",
                "cli": "aws lambda get-provisioned-concurrency-config --function-name <name> --qualifier <qualifier>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier", False, default="$LATEST"),
                ],
                "run": _lambda_rest(
                    "GET",
                    "/2019-09-30/functions/{FunctionName}/provisioned-concurrency",
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "put-provisioned-concurrency",
                "label": "Put provisioned concurrency",
                "cli": "aws lambda put-provisioned-concurrency-config --function-name <name> --qualifier <qualifier> --provisioned-concurrent-executions <n>",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier", False, default="$LATEST"),
                    field("ProvisionedConcurrentExecutions", "Provisioned concurrency", True, kind="number"),
                ],
                "run": _lambda_rest(
                    "PUT",
                    "/2019-09-30/functions/{FunctionName}/provisioned-concurrency",
                    build=_lambda_provisioned,
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "delete-provisioned-concurrency",
                "label": "Delete provisioned concurrency",
                "cli": "aws lambda delete-provisioned-concurrency-config --function-name <name> --qualifier <qualifier>",
                "destructive": True,
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Qualifier", "Qualifier", False, default="$LATEST"),
                ],
                "run": _lambda_rest(
                    "DELETE",
                    "/2019-09-30/functions/{FunctionName}/provisioned-concurrency",
                    query=_lambda_qualifier_query,
                ),
            },
            {
                "id": "invoke-with-response-stream",
                "label": "Invoke with response stream",
                "cli": "aws lambda invoke-with-response-stream --function-name <name> --payload '<json>' out.json",
                "params": [
                    field("FunctionName", "Function name", True),
                    field("Payload", "Payload (JSON)", False, kind="textarea", default="{}"),
                ],
                "run": _lambda_streaming_invoke,
            },
        ],
    },
    "logs": {
        "description": "Log groups, streams and their events.",
        "operations": [
            {
                "id": "describe-log-groups",
                "label": "List log groups",
                "cli": "aws logs describe-log-groups",
                "params": [],
                "run": _json("logs", "Logs_20140328.DescribeLogGroups"),
            },
            {
                "id": "create-log-group",
                "label": "Create log group",
                "cli": "aws logs create-log-group --log-group-name <name>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("logGroupClass", "Log group class", False, placeholder="STANDARD"),
                    field("kmsKeyId", "KMS key ID", False),
                    field("deletionProtectionEnabled", "Deletion protection", False, kind="boolean"),
                    field("tags", "Tags", False, placeholder="team=ops, env=lab"),
                ],
                "run": _json(
                    "logs", "Logs_20140328.CreateLogGroup", build=_logs_create_group
                ),
            },
            {
                "id": "delete-log-group",
                "label": "Delete log group",
                "cli": "aws logs delete-log-group --log-group-name <name>",
                "destructive": True,
                "params": [field("logGroupName", "Log group name", True)],
                "run": _json(
                    "logs", "Logs_20140328.DeleteLogGroup", names=("logGroupName",)
                ),
            },
            {
                "id": "put-retention",
                "label": "Set retention",
                "cli": "aws logs put-retention-policy --log-group-name <name> --retention-in-days <n>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("retentionInDays", "Retention (days)", True, kind="number"),
                ],
                "run": _json(
                    "logs", "Logs_20140328.PutRetentionPolicy", build=_logs_retention
                ),
            },
            {
                "id": "delete-retention",
                "label": "Clear retention",
                "cli": "aws logs delete-retention-policy --log-group-name <name>",
                "destructive": True,
                "params": [field("logGroupName", "Log group name", True)],
                "run": _json(
                    "logs", "Logs_20140328.DeleteRetentionPolicy", names=("logGroupName",)
                ),
            },
            {
                "id": "describe-log-streams",
                "label": "List streams",
                "cli": "aws logs describe-log-streams --log-group-name <name>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("logStreamNamePrefix", "Log stream prefix"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DescribeLogStreams",
                    build=lambda params: {
                        "logGroupName": params["logGroupName"],
                        **(
                            {"logStreamNamePrefix": params["logStreamNamePrefix"]}
                            if str(params.get("logStreamNamePrefix", "")).strip()
                            else {}
                        ),
                    },
                ),
            },
            {
                "id": "create-log-stream",
                "label": "Create log stream",
                "cli": "aws logs create-log-stream --log-group-name <name> --log-stream-name <name>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("logStreamName", "Log stream name", True),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.CreateLogStream",
                    names=("logGroupName", "logStreamName"),
                ),
            },
            {
                "id": "delete-log-stream",
                "label": "Delete log stream",
                "cli": "aws logs delete-log-stream --log-group-name <name> --log-stream-name <name>",
                "destructive": True,
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("logStreamName", "Log stream name", True),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DeleteLogStream",
                    names=("logGroupName", "logStreamName"),
                ),
            },
            {
                "id": "get-events",
                "label": "Read events",
                "cli": "aws logs get-log-events --log-group-name <name> --log-stream-name <stream>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("logStreamName", "Log stream name", True),
                    field("startTime", "Start (epoch ms)", False, kind="number"),
                    field("endTime", "End (epoch ms)", False, kind="number"),
                    field("limit", "Limit", False, kind="number"),
                    field("startFromHead", "From the oldest event", False),
                ],
                "run": _json("logs", "Logs_20140328.GetLogEvents", build=_logs_events),
            },
            {
                "id": "filter-events",
                "label": "Filter events",
                "cli": "aws logs filter-log-events --log-group-name <name> --filter-pattern <pattern>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("filterPattern", "Filter pattern", False),
                    field("logStreamNames", "Log stream names", False),
                    field("startTime", "Start (epoch ms)", False, kind="number"),
                    field("endTime", "End (epoch ms)", False, kind="number"),
                    field("limit", "Limit", False, kind="number"),
                ],
                "run": _json("logs", "Logs_20140328.FilterLogEvents", build=_logs_filter),
            },
            {
                "id": "describe-metric-filters",
                "label": "List metric filters",
                "cli": "aws logs describe-metric-filters --log-group-name <name>",
                "params": [
                    field("logGroupName", "Log group name"),
                    field("filterNamePrefix", "Filter name prefix"),
                    field("limit", "Limit", False, kind="number"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DescribeMetricFilters",
                    build=_logs_listing("filterNamePrefix", names=("logGroupName",)),
                ),
            },
            {
                "id": "put-metric-filter",
                "label": "Create or update metric filter",
                "cli": "aws logs put-metric-filter --log-group-name <name> --filter-name <name> --filter-pattern <pattern> --metric-transformations metricName=<n>,metricNamespace=<ns>,metricValue=<v>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("filterName", "Filter name", True),
                    field("filterPattern", "Filter pattern", False),
                    field("metricName", "Metric name", True),
                    field("metricNamespace", "Metric namespace", True, placeholder="MyApp/Logs"),
                    field("metricValue", "Metric value", False, default="1"),
                    field("defaultValue", "Default value"),
                    field("unit", "Unit"),
                    field("dimensions", "Dimensions (Key=Value, comma-separated)"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.PutMetricFilter",
                    build=_logs_metric_filter,
                ),
            },
            {
                "id": "delete-metric-filter",
                "label": "Delete metric filter",
                "cli": "aws logs delete-metric-filter --log-group-name <name> --filter-name <name>",
                "destructive": True,
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("filterName", "Filter name", True),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DeleteMetricFilter",
                    names=("logGroupName", "filterName"),
                ),
            },
            {
                "id": "describe-subscription-filters",
                "label": "List subscription filters",
                "cli": "aws logs describe-subscription-filters --log-group-name <name>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("filterNamePrefix", "Filter name prefix"),
                    field("limit", "Limit", False, kind="number"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DescribeSubscriptionFilters",
                    build=_logs_listing("filterNamePrefix", names=("logGroupName",)),
                ),
            },
            {
                "id": "put-subscription-filter",
                "label": "Create or update subscription filter",
                "cli": "aws logs put-subscription-filter --log-group-name <name> --filter-name <name> --destination-arn <arn> --filter-pattern <pattern>",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("filterName", "Filter name", True),
                    field("destinationArn", "Destination ARN", True),
                    field("filterPattern", "Filter pattern", False),
                    field("distribution", "Distribution", False, placeholder="ByLogStream"),
                    field("roleArn", "Role ARN"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.PutSubscriptionFilter",
                    build=_logs_subscription_filter,
                ),
            },
            {
                "id": "delete-subscription-filter",
                "label": "Delete subscription filter",
                "cli": "aws logs delete-subscription-filter --log-group-name <name> --filter-name <name>",
                "destructive": True,
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("filterName", "Filter name", True),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DeleteSubscriptionFilter",
                    names=("logGroupName", "filterName"),
                ),
            },
            {
                "id": "list-tags-for-resource",
                "label": "List tags for a resource",
                "cli": "aws logs list-tags-for-resource --resource-arn <arn>",
                "params": [field("resourceArn", "Resource ARN", True)],
                "run": _json(
                    "logs",
                    "Logs_20140328.ListTagsForResource",
                    names=("resourceArn",),
                ),
            },
            {
                "id": "tag-resource",
                "label": "Add tags to a resource",
                "cli": "aws logs tag-resource --resource-arn <arn> --tags key=value",
                "params": [
                    field("resourceArn", "Resource ARN", True),
                    field("tags", "Tags", True, placeholder="team=ops, env=lab"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.TagResource",
                    build=lambda params: {
                        "resourceArn": params["resourceArn"],
                        "tags": _logs_tags_map(params.get("tags")),
                    },
                ),
            },
            {
                "id": "untag-resource",
                "label": "Remove tags from a resource",
                "cli": "aws logs untag-resource --resource-arn <arn> --tag-keys key",
                "destructive": True,
                "params": [
                    field("resourceArn", "Resource ARN", True),
                    field("tagKeys", "Tag keys (comma-separated)", True),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.UntagResource",
                    build=lambda params: {
                        "resourceArn": params["resourceArn"],
                        "tagKeys": _logs_tag_keys(params.get("tagKeys")),
                    },
                ),
            },
            {
                "id": "list-tags-log-group",
                "label": "List tags for a log group (legacy)",
                "cli": "aws logs list-tags-log-group --log-group-name <name>",
                "params": [field("logGroupName", "Log group name", True)],
                "run": _json(
                    "logs",
                    "Logs_20140328.ListTagsLogGroup",
                    names=("logGroupName",),
                ),
            },
            {
                "id": "tag-log-group",
                "label": "Add tags to a log group (legacy)",
                "cli": "aws logs tag-log-group --log-group-name <name> --tags key=value",
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("tags", "Tags", True, placeholder="team=ops, env=lab"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.TagLogGroup",
                    build=lambda params: {
                        "logGroupName": params["logGroupName"],
                        "tags": _logs_tags_map(params.get("tags")),
                    },
                ),
            },
            {
                "id": "untag-log-group",
                "label": "Remove tags from a log group (legacy)",
                "cli": "aws logs untag-log-group --log-group-name <name> --tags key",
                "destructive": True,
                "params": [
                    field("logGroupName", "Log group name", True),
                    field("tagKeys", "Tag keys (comma-separated)", True),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.UntagLogGroup",
                    build=lambda params: {
                        "logGroupName": params["logGroupName"],
                        "tags": _logs_tag_keys(params.get("tagKeys")),
                    },
                ),
            },
            {
                "id": "start-query",
                "label": "Start a Logs Insights query",
                "cli": "aws logs start-query --log-group-names <names> --start-time <epoch> --end-time <epoch> --query-string <query>",
                "params": [
                    field("logGroupNames", "Log group names", True, placeholder="a, b"),
                    field("queryString", "Query string", True, kind="textarea", default="fields @timestamp, @message"),
                    field("startTime", "Start time (epoch seconds)", False, kind="number"),
                    field("endTime", "End time (epoch seconds)", False, kind="number"),
                    field("limit", "Limit", False, kind="number"),
                ],
                "run": _json("logs", "Logs_20140328.StartQuery", build=_logs_query),
            },
            {
                "id": "get-query-results",
                "label": "Get query results",
                "cli": "aws logs get-query-results --query-id <id>",
                "params": [
                    field("queryId", "Query ID", True),
                    field("maxItems", "Max items", False, kind="number"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.GetQueryResults",
                    build=lambda params: {
                        "queryId": params["queryId"],
                        **
                        (
                            {"maxItems": _logs_integer("maxItems", params)}
                            if _logs_integer("maxItems", params) is not None
                            else {}
                        ),
                    },
                ),
            },
            {
                "id": "stop-query",
                "label": "Stop query",
                "cli": "aws logs stop-query --query-id <id>",
                "destructive": True,
                "params": [field("queryId", "Query ID", True)],
                "run": _json("logs", "Logs_20140328.StopQuery", names=("queryId",)),
            },
            {
                "id": "describe-destinations",
                "label": "List destinations",
                "cli": "aws logs describe-destinations",
                "params": [
                    field("destinationNamePrefix", "Destination name prefix"),
                    field("limit", "Limit", False, kind="number"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DescribeDestinations",
                    build=_logs_listing("destinationNamePrefix"),
                ),
            },
            {
                "id": "put-destination",
                "label": "Create or update destination",
                "cli": "aws logs put-destination --destination-name <name> --target-arn <arn> --role-arn <arn>",
                "params": [
                    field("destinationName", "Destination name", True),
                    field("targetArn", "Target ARN", True),
                    field("roleArn", "Role ARN", True),
                    field("accessPolicy", "Access policy", False, kind="textarea"),
                ],
                "run": _json("logs", "Logs_20140328.PutDestination", build=_logs_destination),
            },
            {
                "id": "delete-destination",
                "label": "Delete destination",
                "cli": "aws logs delete-destination --destination-name <name>",
                "destructive": True,
                "params": [field("destinationName", "Destination name", True)],
                "run": _json(
                    "logs", "Logs_20140328.DeleteDestination", names=("destinationName",)
                ),
            },
            {
                "id": "put-destination-policy",
                "label": "Set destination access policy",
                "cli": "aws logs put-destination-policy --destination-name <name> --access-policy <policy>",
                "params": [
                    field("destinationName", "Destination name", True),
                    field("accessPolicy", "Access policy", True, kind="textarea"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.PutDestinationPolicy",
                    names=("destinationName", "accessPolicy"),
                ),
            },
            {
                "id": "describe-delivery-sources",
                "label": "List delivery sources",
                "cli": "aws logs describe-delivery-sources",
                "params": [field("limit", "Limit", False, kind="number")],
                "run": _json(
                    "logs", "Logs_20140328.DescribeDeliverySources", build=_logs_listing()
                ),
            },
            {
                "id": "put-delivery-source",
                "label": "Create or update delivery source",
                "cli": "aws logs put-delivery-source --name <name> --resource-arn <arn> --log-type <type>",
                "params": [
                    field("name", "Name", True),
                    field("resourceArn", "Resource ARN", True),
                    field("logType", "Log type", True),
                ],
                "run": _json(
                    "logs", "Logs_20140328.PutDeliverySource", names=("name", "resourceArn", "logType")
                ),
            },
            {
                "id": "get-delivery-source",
                "label": "Get delivery source",
                "cli": "aws logs get-delivery-source --name <name>",
                "params": [field("name", "Name", True)],
                "run": _json("logs", "Logs_20140328.GetDeliverySource", names=("name",)),
            },
            {
                "id": "delete-delivery-source",
                "label": "Delete delivery source",
                "cli": "aws logs delete-delivery-source --name <name>",
                "destructive": True,
                "params": [field("name", "Name", True)],
                "run": _json("logs", "Logs_20140328.DeleteDeliverySource", names=("name",)),
            },
            {
                "id": "describe-delivery-destinations",
                "label": "List delivery destinations",
                "cli": "aws logs describe-delivery-destinations",
                "params": [field("limit", "Limit", False, kind="number")],
                "run": _json(
                    "logs",
                    "Logs_20140328.DescribeDeliveryDestinations",
                    build=_logs_listing(),
                ),
            },
            {
                "id": "put-delivery-destination",
                "label": "Create or update delivery destination",
                "cli": "aws logs put-delivery-destination --name <name> --delivery-destination-configuration destinationResourceArn=<arn>",
                "params": [
                    field("name", "Name", True),
                    field("destinationResourceArn", "Destination resource ARN", True),
                    field("outputFormat", "Output format", False, default="json"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.PutDeliveryDestination",
                    build=_logs_delivery_destination,
                ),
            },
            {
                "id": "get-delivery-destination",
                "label": "Get delivery destination",
                "cli": "aws logs get-delivery-destination --name <name>",
                "params": [field("name", "Name", True)],
                "run": _json(
                    "logs", "Logs_20140328.GetDeliveryDestination", names=("name",)
                ),
            },
            {
                "id": "delete-delivery-destination",
                "label": "Delete delivery destination",
                "cli": "aws logs delete-delivery-destination --name <name>",
                "destructive": True,
                "params": [field("name", "Name", True)],
                "run": _json(
                    "logs", "Logs_20140328.DeleteDeliveryDestination", names=("name",)
                ),
            },
            {
                "id": "put-delivery-destination-policy",
                "label": "Set delivery destination policy",
                "cli": "aws logs put-delivery-destination-policy --delivery-destination-name <name> --delivery-destination-policy <policy>",
                "params": [
                    field("deliveryDestinationName", "Delivery destination name", True),
                    field("policy", "Policy", True, kind="textarea"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.PutDeliveryDestinationPolicy",
                    build=lambda params: {
                        "deliveryDestinationName": params["deliveryDestinationName"],
                        "deliveryDestinationPolicy": params["policy"],
                    },
                ),
            },
            {
                "id": "get-delivery-destination-policy",
                "label": "Get delivery destination policy",
                "cli": "aws logs get-delivery-destination-policy --delivery-destination-name <name>",
                "params": [field("deliveryDestinationName", "Delivery destination name", True)],
                "run": _json(
                    "logs",
                    "Logs_20140328.GetDeliveryDestinationPolicy",
                    names=("deliveryDestinationName",),
                ),
            },
            {
                "id": "delete-delivery-destination-policy",
                "label": "Delete delivery destination policy",
                "cli": "aws logs delete-delivery-destination-policy --delivery-destination-name <name>",
                "destructive": True,
                "params": [field("deliveryDestinationName", "Delivery destination name", True)],
                "run": _json(
                    "logs",
                    "Logs_20140328.DeleteDeliveryDestinationPolicy",
                    names=("deliveryDestinationName",),
                ),
            },
            {
                "id": "describe-deliveries",
                "label": "List deliveries",
                "cli": "aws logs describe-deliveries",
                "params": [field("limit", "Limit", False, kind="number")],
                "run": _json(
                    "logs", "Logs_20140328.DescribeDeliveries", build=_logs_listing()
                ),
            },
            {
                "id": "create-delivery",
                "label": "Create delivery",
                "cli": "aws logs create-delivery --delivery-source-name <name> --delivery-destination-arn <arn>",
                "params": [
                    field("deliverySourceName", "Delivery source name", True),
                    field("deliveryDestinationArn", "Delivery destination ARN", True),
                    field("recordFields", "Record fields", False, placeholder="eventId, eventName"),
                    field("fieldDelimiter", "Field delimiter"),
                ],
                "run": _json("logs", "Logs_20140328.CreateDelivery", build=_logs_delivery),
            },
            {
                "id": "get-delivery",
                "label": "Get delivery",
                "cli": "aws logs get-delivery --id <id>",
                "params": [field("id", "Delivery ID", True)],
                "run": _json("logs", "Logs_20140328.GetDelivery", names=("id",)),
            },
            {
                "id": "delete-delivery",
                "label": "Delete delivery",
                "cli": "aws logs delete-delivery --id <id>",
                "destructive": True,
                "params": [field("id", "Delivery ID", True)],
                "run": _json("logs", "Logs_20140328.DeleteDelivery", names=("id",)),
            },
            {
                "id": "describe-resource-policies",
                "label": "List resource policies",
                "cli": "aws logs describe-resource-policies",
                "params": [
                    field("policyScope", "Policy scope", False, placeholder="ACCOUNT"),
                    field("resourceArn", "Resource ARN"),
                    field("limit", "Limit", False, kind="number"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DescribeResourcePolicies",
                    build=_logs_listing(extra=("policyScope", "resourceArn")),
                ),
            },
            {
                "id": "put-resource-policy",
                "label": "Create or update resource policy",
                "cli": "aws logs put-resource-policy --policy-name <name> --policy-document <policy>",
                "params": [
                    field("policyName", "Policy name", True),
                    field("policyDocument", "Policy document", True, kind="textarea"),
                    field("expectedRevisionId", "Expected revision ID"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.PutResourcePolicy",
                    names=("policyName", "policyDocument", "expectedRevisionId"),
                ),
            },
            {
                "id": "delete-resource-policy",
                "label": "Delete resource policy",
                "cli": "aws logs delete-resource-policy --policy-name <name>",
                "destructive": True,
                "params": [
                    field("policyName", "Policy name", True),
                    field("expectedRevisionId", "Expected revision ID"),
                ],
                "run": _json(
                    "logs",
                    "Logs_20140328.DeleteResourcePolicy",
                    names=("policyName", "expectedRevisionId"),
                ),
            },
        ],
    },
    "monitoring": {
        "description": "Metrics, alarms, composite alarms and dashboards.",
        "operations": [
            {
                "id": "put-metric-data",
                "label": "Publish metric data",
                "cli": "aws cloudwatch put-metric-data --namespace <namespace> --metric-data file://data.json",
                "params": [
                    field("Namespace", "Namespace", True, placeholder="AWS/Lambda"),
                    field("MetricName", "Metric name", True),
                    field("Value", "Value", True, kind="number"),
                    field("Unit", "Unit", False, placeholder="Count"),
                    field("Dimensions", "Dimensions", False, placeholder="Name=Value, Env=ops"),
                    field("Timestamp", "Timestamp (epoch seconds or ISO)"),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "PutMetricData",
                    build=_cw_put_metric_data,
                ),
            },
            {
                "id": "get-metric-statistics",
                "label": "Get metric statistics",
                "cli": "aws cloudwatch get-metric-statistics --namespace <ns> --metric-name <name> --start-time <t> --end-time <t> --period 60 --statistics Average",
                "params": [
                    field("Namespace", "Namespace", True),
                    field("MetricName", "Metric name", True),
                    field("StartTime", "Start time", False),
                    field("EndTime", "End time", False),
                    field("Period", "Period (seconds)", False, kind="number", default="60"),
                    field("Statistics", "Statistics", False, placeholder="Average, Sum"),
                    field("Dimensions", "Dimensions", False, placeholder="Name=Value"),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "GetMetricStatistics",
                    build=_cw_get_metric_statistics,
                ),
            },
            {
                "id": "get-metric-data",
                "label": "Get metric data",
                "cli": "aws cloudwatch get-metric-data --metric-data-queries file://queries.json --start-time <t> --end-time <t>",
                "params": [
                    field("QueriesJson", "Metric data queries (JSON)", True, kind="textarea"),
                    field("StartTime", "Start time", False),
                    field("EndTime", "End time", False),
                    field("ScanBy", "Scan by", False),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "GetMetricData", build=_cw_get_metric_data
                ),
            },
            {
                "id": "list-metrics",
                "label": "List metrics",
                "cli": "aws cloudwatch list-metrics --namespace <namespace>",
                "params": [
                    field("Namespace", "Namespace"),
                    field("MetricName", "Metric name"),
                    field("Dimensions", "Dimensions", False, placeholder="Name=Value"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "ListMetrics", build=_cw_list_metrics
                ),
            },
            {
                "id": "put-metric-alarm",
                "label": "Create metric alarm",
                "cli": "aws cloudwatch put-metric-alarm --alarm-name <name> --metric-name <name> --namespace <ns> --statistic Average --period 60 --evaluation-periods 1 --threshold 1 --comparison-operator GreaterThanThreshold",
                "params": [
                    field("AlarmName", "Alarm name", True),
                    field("AlarmDescription", "Description"),
                    field("Namespace", "Namespace", True),
                    field("MetricName", "Metric name", True),
                    field("Statistic", "Statistic", False, default="Average"),
                    field("Period", "Period (seconds)", False, kind="number", default="60"),
                    field("EvaluationPeriods", "Evaluation periods", False, kind="number", default="1"),
                    field("Threshold", "Threshold", True, kind="number"),
                    field("ComparisonOperator", "Comparison operator", False, default="GreaterThanThreshold"),
                    field("Dimensions", "Dimensions", False, placeholder="Name=Value"),
                    field("AlarmActions", "Alarm actions", False, placeholder="arn:aws:sns:..."),
                    field("OKActions", "OK actions", False, placeholder="arn:aws:sns:..."),
                    field("TreatMissingData", "Treat missing data", False),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "PutMetricAlarm",
                    build=_cw_put_metric_alarm,
                ),
            },
            {
                "id": "put-composite-alarm",
                "label": "Create composite alarm",
                "cli": "aws cloudwatch put-composite-alarm --alarm-name <name> --alarm-rule <rule>",
                "params": [
                    field("AlarmName", "Alarm name", True),
                    field("AlarmRule", "Alarm rule", True, placeholder='ALARM("child")'),
                    field("AlarmDescription", "Description"),
                    field("AlarmActions", "Alarm actions", False, placeholder="arn:aws:sns:..."),
                    field("OKActions", "OK actions", False, placeholder="arn:aws:sns:..."),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "PutCompositeAlarm",
                    build=_cw_put_composite_alarm,
                ),
            },
            {
                "id": "describe-alarms",
                "label": "List alarms",
                "cli": "aws cloudwatch describe-alarms",
                "params": [
                    field("AlarmNames", "Alarm names", False, placeholder="a, b"),
                    field("AlarmNamePrefix", "Alarm name prefix"),
                    field("StateValue", "State"),
                    field("AlarmTypes", "Alarm types", False, placeholder="MetricAlarm, CompositeAlarm"),
                    field("MaxRecords", "Max records", False, kind="number"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "DescribeAlarms", build=_cw_describe_alarms
                ),
            },
            {
                "id": "describe-alarms-for-metric",
                "label": "List alarms for a metric",
                "cli": "aws cloudwatch describe-alarms-for-metric --namespace <ns> --metric-name <name>",
                "params": [
                    field("Namespace", "Namespace", True),
                    field("MetricName", "Metric name", True),
                    field("Statistic", "Statistic"),
                    field("Period", "Period (seconds)", False, kind="number"),
                    field("Dimensions", "Dimensions", False, placeholder="Name=Value"),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "DescribeAlarmsForMetric",
                    build=_cw_describe_alarms_for_metric,
                ),
            },
            {
                "id": "describe-alarm-history",
                "label": "Alarm history",
                "cli": "aws cloudwatch describe-alarm-history --alarm-name <name>",
                "params": [
                    field("AlarmName", "Alarm name"),
                    field("AlarmTypes", "Alarm types", False, placeholder="MetricAlarm, CompositeAlarm"),
                    field("HistoryItemType", "History item type"),
                    field("StartDate", "Start date"),
                    field("EndDate", "End date"),
                    field("MaxRecords", "Max records", False, kind="number"),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "DescribeAlarmHistory",
                    build=_cw_describe_alarm_history,
                ),
            },
            {
                "id": "delete-alarms",
                "label": "Delete alarms",
                "cli": "aws cloudwatch delete-alarms --alarm-names <name>",
                "destructive": True,
                "params": [
                    field("AlarmNames", "Alarm names", True, placeholder="a, b"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "DeleteAlarms", build=_cw_alarm_names
                ),
            },
            {
                "id": "set-alarm-state",
                "label": "Set alarm state",
                "cli": "aws cloudwatch set-alarm-state --alarm-name <name> --state-value ALARM --state-reason <reason>",
                "params": [
                    field("AlarmName", "Alarm name", True),
                    field("StateValue", "State", True, placeholder="OK, ALARM or INSUFFICIENT_DATA"),
                    field("StateReason", "Reason", True),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "SetAlarmState", build=_cw_set_alarm_state
                ),
            },
            {
                "id": "enable-alarm-actions",
                "label": "Enable alarm actions",
                "cli": "aws cloudwatch enable-alarm-actions --alarm-names <name>",
                "params": [
                    field("AlarmNames", "Alarm names", True, placeholder="a, b"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "EnableAlarmActions", build=_cw_alarm_names
                ),
            },
            {
                "id": "disable-alarm-actions",
                "label": "Disable alarm actions",
                "cli": "aws cloudwatch disable-alarm-actions --alarm-names <name>",
                "params": [
                    field("AlarmNames", "Alarm names", True, placeholder="a, b"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "DisableAlarmActions", build=_cw_alarm_names
                ),
            },
            {
                "id": "tag-resource",
                "label": "Add tags",
                "cli": "aws cloudwatch tag-resource --resource-arn <arn> --tags Key=value",
                "params": [
                    field("ResourceARN", "Resource ARN", True),
                    field("Tags", "Tags", True, placeholder="team=ops, env=lab"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "TagResource", build=_cw_tag_resource
                ),
            },
            {
                "id": "untag-resource",
                "label": "Remove tags",
                "cli": "aws cloudwatch untag-resource --resource-arn <arn> --tag-keys <key>",
                "destructive": True,
                "params": [
                    field("ResourceARN", "Resource ARN", True),
                    field("TagKeys", "Tag keys (comma-separated)", True),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "UntagResource", build=_cw_untag_resource
                ),
            },
            {
                "id": "list-tags-for-resource",
                "label": "List tags",
                "cli": "aws cloudwatch list-tags-for-resource --resource-arn <arn>",
                "params": [
                    field("ResourceARN", "Resource ARN", True),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "ListTagsForResource",
                    build=_cw_list_tags_for_resource,
                ),
            },
            {
                "id": "put-dashboard",
                "label": "Create or update dashboard",
                "cli": "aws cloudwatch put-dashboard --dashboard-name <name> --dashboard-body file://dashboard.json",
                "params": [
                    field("DashboardName", "Dashboard name", True),
                    field(
                        "DashboardBody",
                        "Dashboard body (JSON)",
                        True,
                        kind="textarea",
                        default='{"widgets": []}',
                    ),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "PutDashboard", build=_cw_put_dashboard
                ),
            },
            {
                "id": "get-dashboard",
                "label": "Get dashboard",
                "cli": "aws cloudwatch get-dashboard --dashboard-name <name>",
                "params": [
                    field("DashboardName", "Dashboard name", True),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "GetDashboard", build=_cw_get_dashboard
                ),
            },
            {
                "id": "delete-dashboards",
                "label": "Delete dashboards",
                "cli": "aws cloudwatch delete-dashboards --dashboard-names <name>",
                "destructive": True,
                "params": [
                    field("DashboardNames", "Dashboard names", True, placeholder="a, b"),
                ],
                "run": _json(
                    "monitoring",
                    CW_TARGET + "DeleteDashboards",
                    build=_cw_delete_dashboards,
                ),
            },
            {
                "id": "list-dashboards",
                "label": "List dashboards",
                "cli": "aws cloudwatch list-dashboards",
                "params": [
                    field("DashboardNamePrefix", "Dashboard name prefix"),
                ],
                "run": _json(
                    "monitoring", CW_TARGET + "ListDashboards", build=_cw_list_dashboards
                ),
            },
        ],
    },
    "secretsmanager": {
        "description": "Secrets (the lab's own credentials never live here).",
        "operations": [
            {
                "id": "list-secrets",
                "label": "List secrets",
                "cli": "aws secretsmanager list-secrets",
                "params": [
                    field("IncludePlannedDeletion", "Include planned deletion", False, kind="checkbox"),
                    field("Filters", "Filters (JSON)", False, kind="textarea", placeholder='[{"Key": "name", "Values": ["ops"]}]'),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _sm("ListSecrets", build=_sm_list_body),
            },
            {
                "id": "create-secret",
                "label": "Create secret",
                "cli": "aws secretsmanager create-secret --name … --secret-string …",
                "params": [
                    field("Name", "Name", True),
                    field("Description", "Description"),
                    field("SecretString", "Secret string", False, kind="textarea"),
                    field("SecretBinary", "Secret binary (base64)", False, kind="textarea"),
                    field("KmsKeyId", "KMS key ID"),
                    field("ClientRequestToken", "Client request token"),
                    field("Tags", "Tags", False, placeholder="team=platform, env=dev"),
                    field("RotationLambdaARN", "Rotation Lambda ARN"),
                    field("AutomaticallyAfterDays", "Rotate after (days)", False, kind="number"),
                ],
                "run": _sm("CreateSecret", build=_sm_create_body),
            },
            {
                "id": "get-secret-value",
                "label": "Get secret value",
                "cli": "aws secretsmanager get-secret-value --secret-id <id>",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("VersionId", "Version ID"),
                    field("VersionStage", "Version stage", False, placeholder="AWSCURRENT"),
                ],
                "run": _sm("GetSecretValue", build=_sm_get_value_body),
            },
            {
                "id": "describe-secret",
                "label": "Describe secret",
                "cli": "aws secretsmanager describe-secret --secret-id <id>",
                "params": [field("SecretId", "Secret ID", True)],
                "run": _sm("DescribeSecret", build=_sm_secret_body),
            },
            {
                "id": "put-secret-value",
                "label": "Put secret value",
                "cli": "aws secretsmanager put-secret-value --secret-id …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("SecretString", "Secret string", False, kind="textarea"),
                    field("SecretBinary", "Secret binary (base64)", False, kind="textarea"),
                    field("VersionStages", "Version stages", False, placeholder="AWSCURRENT, CUSTOM"),
                    field("ClientRequestToken", "Client request token"),
                ],
                "run": _sm("PutSecretValue", build=_sm_put_value_body),
            },
            {
                "id": "update-secret",
                "label": "Update secret",
                "cli": "aws secretsmanager update-secret --secret-id …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("Description", "Description"),
                    field("KmsKeyId", "KMS key ID"),
                    field("SecretString", "Secret string", False, kind="textarea"),
                    field("SecretBinary", "Secret binary (base64)", False, kind="textarea"),
                ],
                "run": _sm("UpdateSecret", build=_sm_update_body),
            },
            {
                "id": "update-secret-version-stage",
                "label": "Update secret version stage",
                "cli": "aws secretsmanager update-secret-version-stage --secret-id … --version-stage …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("VersionStage", "Version stage", True),
                    field("MoveToVersionId", "Move to version ID"),
                    field("RemoveFromVersionId", "Remove from version ID"),
                ],
                "run": _sm("UpdateSecretVersionStage", build=_sm_update_stage_body),
            },
            {
                "id": "delete-secret",
                "label": "Delete secret",
                "cli": "aws secretsmanager delete-secret --secret-id …",
                "destructive": True,
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("RecoveryWindowInDays", "Recovery window (days)", False, kind="number"),
                    field("ForceDeleteWithoutRecovery", "Force delete without recovery", False, kind="checkbox"),
                ],
                "run": _sm("DeleteSecret", build=_sm_delete_body),
            },
            {
                "id": "restore-secret",
                "label": "Restore secret",
                "cli": "aws secretsmanager restore-secret --secret-id <id>",
                "params": [field("SecretId", "Secret ID", True)],
                "run": _sm("RestoreSecret", build=_sm_secret_body),
            },
            {
                "id": "rotate-secret",
                "label": "Rotate secret",
                "cli": "aws secretsmanager rotate-secret --secret-id …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("RotationLambdaARN", "Rotation Lambda ARN"),
                    field("AutomaticallyAfterDays", "Rotate after (days)", False, kind="number"),
                    field("RotateImmediately", "Rotate immediately", False, kind="checkbox"),
                ],
                "run": _sm("RotateSecret", build=_sm_rotate_body),
            },
            {
                "id": "cancel-rotate-secret",
                "label": "Cancel rotate secret",
                "cli": "aws secretsmanager cancel-rotate-secret --secret-id <id>",
                "params": [field("SecretId", "Secret ID", True)],
                "run": _sm("CancelRotateSecret", build=_sm_secret_body),
            },
            {
                "id": "get-random-password",
                "label": "Get random password",
                "cli": "aws secretsmanager get-random-password --password-length …",
                "params": [
                    field("PasswordLength", "Password length", False, kind="number"),
                    field("ExcludeCharacters", "Exclude characters"),
                    field("ExcludeNumbers", "Exclude numbers", False, kind="checkbox"),
                    field("ExcludePunctuation", "Exclude punctuation", False, kind="checkbox"),
                    field("ExcludeUppercase", "Exclude uppercase", False, kind="checkbox"),
                    field("ExcludeLowercase", "Exclude lowercase", False, kind="checkbox"),
                    field("IncludeSpace", "Include space", False, kind="checkbox"),
                    field("RequireEachIncludedType", "Require each included type", False, kind="checkbox"),
                ],
                "run": _sm("GetRandomPassword", build=_sm_random_password_body),
            },
            {
                "id": "list-secret-version-ids",
                "label": "List secret version IDs",
                "cli": "aws secretsmanager list-secret-version-ids --secret-id …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                    field("IncludeDeprecated", "Include deprecated", False, kind="checkbox"),
                ],
                "run": _sm("ListSecretVersionIds", build=_sm_versions_body),
            },
            {
                "id": "replicate-secret-to-regions",
                "label": "Replicate secret to regions",
                "cli": "aws secretsmanager replicate-secret-to-regions --secret-id … --add-replica-regions …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("AddReplicaRegions", "Replica regions", True, kind="textarea", placeholder="us-west-2 or region=kms"),
                    field("ForceOverwriteReplicaSecret", "Force overwrite replica", False, kind="checkbox"),
                ],
                "run": _sm("ReplicateSecretToRegions", build=_sm_replicate_body),
            },
            {
                "id": "remove-regions-from-replication",
                "label": "Remove regions from replication",
                "cli": "aws secretsmanager remove-regions-from-replication --secret-id … --remove-replica-regions …",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("RemoveReplicaRegions", "Replica regions", True, placeholder="us-west-2"),
                ],
                "run": _sm("RemoveRegionsFromReplication", build=_sm_remove_regions_body),
            },
            {
                "id": "stop-replication-to-replica",
                "label": "Stop replication to replica",
                "cli": "aws secretsmanager stop-replication-to-replica --secret-id …",
                "params": [field("SecretId", "Secret ID", True)],
                "run": _sm("StopReplicationToReplica", build=_sm_secret_body),
            },
            {
                "id": "tag-resource",
                "label": "Tag resource",
                "cli": "aws secretsmanager tag-resource --secret-id … --tags Key=…,Value=…",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("Tags", "Tags", True, placeholder="team=platform, env=dev"),
                ],
                "run": _sm("TagResource", build=_sm_tag_body),
            },
            {
                "id": "untag-resource",
                "label": "Untag resource",
                "cli": "aws secretsmanager untag-resource --secret-id … --tag-keys …",
                "destructive": True,
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("TagKeys", "Tag keys", True, placeholder="team, env"),
                ],
                "run": _sm("UntagResource", build=_sm_untag_body),
            },
            {
                "id": "put-resource-policy",
                "label": "Put resource policy",
                "cli": "aws secretsmanager put-resource-policy --secret-id … --resource-policy file://policy.json",
                "params": [
                    field("SecretId", "Secret ID", True),
                    field("ResourcePolicy", "Resource policy (JSON)", True, kind="textarea"),
                    field("BlockPublicPolicy", "Block public policy", False, kind="checkbox"),
                ],
                "run": _sm("PutResourcePolicy", build=_sm_policy_body),
            },
            {
                "id": "get-resource-policy",
                "label": "Get resource policy",
                "cli": "aws secretsmanager get-resource-policy --secret-id <id>",
                "params": [field("SecretId", "Secret ID", True)],
                "run": _sm("GetResourcePolicy", build=_sm_secret_body),
            },
            {
                "id": "delete-resource-policy",
                "label": "Delete resource policy",
                "cli": "aws secretsmanager delete-resource-policy --secret-id <id>",
                "destructive": True,
                "params": [field("SecretId", "Secret ID", True)],
                "run": _sm("DeleteResourcePolicy", build=_sm_secret_body),
            },
            {
                "id": "validate-resource-policy",
                "label": "Validate resource policy",
                "cli": "aws secretsmanager validate-resource-policy --resource-policy file://policy.json",
                "params": [
                    field("SecretId", "Secret ID"),
                    field("ResourcePolicy", "Resource policy (JSON)", True, kind="textarea"),
                    field("BlockPublicPolicy", "Block public policy", False, kind="checkbox"),
                ],
                "run": _sm("ValidateResourcePolicy", build=_sm_validate_policy_body),
            },
        ],
    },
    "ssm": {
        "description": "Parameter Store and Run Command.",
        "operations": [
            {
                "id": "describe-parameters",
                "label": "List parameters",
                "cli": "aws ssm describe-parameters",
                "params": [],
                "run": _json("ssm", "AmazonSSM.DescribeParameters"),
            },
            {
                "id": "put-parameter",
                "label": "Put parameter",
                "cli": "aws ssm put-parameter --name … --value … --type String",
                "params": [
                    field("Name", "Name", True),
                    field("Value", "Value", True),
                    field("Type", "Type", False, default="String"),
                    field("Overwrite", "Overwrite", False, kind="checkbox"),
                ],
                "run": _json(
                    "ssm", "AmazonSSM.PutParameter",
                    build=lambda p: {
                        "Name": p["Name"],
                        "Value": p["Value"],
                        "Type": p.get("Type") or "String",
                        "Overwrite": bool(p.get("Overwrite")),
                    },
                ),
            },
            {
                "id": "get-parameter",
                "label": "Get parameter",
                "cli": "aws ssm get-parameter --name <name>",
                "params": [field("Name", "Name", True)],
                "run": _json("ssm", "AmazonSSM.GetParameter", build=lambda p: {
                    "Name": p["Name"], "WithDecryption": True,
                }),
            },
            {
                "id": "delete-parameter",
                "label": "Delete parameter",
                "cli": "aws ssm delete-parameter --name <name>",
                "destructive": True,
                "params": [field("Name", "Name", True)],
                "run": _json("ssm", "AmazonSSM.DeleteParameter", names=("Name",)),
            },
            {
                "id": "describe-instance-information",
                "label": "Describe instance information",
                "cli": "aws ssm describe-instance-information",
                "params": [],
                "run": _json("ssm", "AmazonSSM.DescribeInstanceInformation", build=lambda p: {}),
            },
            {
                "id": "send-command",
                "label": "Send command",
                "cli": "aws ssm send-command --document-name AWS-RunShellScript --instance-ids <id> --parameters commands=<command>",
                "params": [
                    field("InstanceIds", "Instance IDs", True),
                    field("Commands", "Commands", True, kind="textarea"),
                ],
                "run": _json("ssm", "AmazonSSM.SendCommand", build=_ssm_send_command_body),
            },
            {
                "id": "get-command-invocation",
                "label": "Get command invocation",
                "cli": "aws ssm get-command-invocation --command-id <id> --instance-id <id>",
                "params": [field("CommandId", "Command ID", True), field("InstanceId", "Instance ID", True)],
                "run": _json("ssm", "AmazonSSM.GetCommandInvocation", names=("CommandId", "InstanceId")),
            },
        ],
    },
    "kinesis": {
        "description": "Streams.",
        "operations": [
            {
                "id": "list-streams",
                "label": "List streams",
                "cli": "aws kinesis list-streams",
                "params": [],
                "run": _json("kinesis", "Kinesis_20131202.ListStreams"),
            },
            {
                "id": "create-stream",
                "label": "Create stream",
                "cli": "aws kinesis create-stream --stream-name … --shard-count 1",
                "params": [
                    field("StreamName", "Stream name", True),
                    field("ShardCount", "Shard count", False, kind="number", default="1"),
                ],
                "run": _json(
                    "kinesis", "Kinesis_20131202.CreateStream",
                    build=lambda p: {
                        "StreamName": p["StreamName"],
                        "ShardCount": int(p.get("ShardCount") or 1),
                    },
                ),
            },
            {
                "id": "delete-stream",
                "label": "Delete stream",
                "cli": "aws kinesis delete-stream --stream-name <name>",
                "destructive": True,
                "params": [field("StreamName", "Stream name", True)],
                "run": _json(
                    "kinesis", "Kinesis_20131202.DeleteStream",
                    names=("StreamName",),
                ),
            },
        ],
    },
    "stepfunctions": {
        "description": "State machines.",
        "operations": [
            {
                "id": "list-state-machines",
                "label": "List state machines",
                "cli": "aws stepfunctions list-state-machines",
                "params": [],
                "run": _json("states", "AWSStepFunctions.ListStateMachines"),
            },
            {
                "id": "create-state-machine",
                "label": "Create state machine",
                "cli": "aws stepfunctions create-state-machine …",
                "params": [
                    field("name", "Name", True),
                    field("roleArn", "Role ARN", True,
                          placeholder="arn:aws:iam::111111111111:role/service-role/StatesExecutionRole"),
                    field("definition", "Definition (JSON)", False, kind="textarea",
                          placeholder='{"StartAt": "Done", "States": {"Done": {"Type": "Succeed"}}}'),
                ],
                "run": _json(
                    "stepfunctions", "AWSStepFunctions.CreateStateMachine",
                    build=lambda p: {
                        "name": p["name"],
                        "roleArn": p["roleArn"],
                        "definition": _pass_state(p),
                    },
                ),
            },
            {
                "id": "delete-state-machine",
                "label": "Delete state machine",
                "cli": "aws stepfunctions delete-state-machine --state-machine-arn <arn>",
                "destructive": True,
                "params": [field("stateMachineArn", "State machine ARN", True)],
                "run": _json(
                    "stepfunctions", "AWSStepFunctions.DeleteStateMachine",
                    names=("stateMachineArn",),
                ),
            },
        ],
    },
    "ecr": {
        "description": "Container image repositories.",
        "operations": [
            {
                "id": "describe-repositories",
                "label": "Repositories",
                "cli": "aws ecr describe-repositories",
                "params": [],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DescribeRepositories"
                ),
            },
            {
                "id": "list-images",
                "label": "List images",
                "cli": "aws ecr list-images --repository-name <name>",
                "params": [field("repositoryName", "Repository name", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.ListImages",
                    names=("repositoryName",),
                ),
            },
            {
                "id": "describe-images",
                "label": "Describe images",
                "cli": "aws ecr describe-images --repository-name <name>",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field(
                        "imageIds", "Image tags or digests",
                        placeholder="v1, sha256:… (empty lists every image)",
                    ),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DescribeImages",
                    build=_ecr_image_ids,
                ),
            },
            {
                "id": "create-repository",
                "label": "Create repository",
                "cli": "aws ecr create-repository --repository-name <name>",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field(
                        "imageTagMutability", "Tag mutability",
                        placeholder="MUTABLE (default) or IMMUTABLE",
                    ),
                    field("scanOnPush", "Scan images on push", False, kind="checkbox"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.CreateRepository",
                    build=_ecr_new_repository,
                ),
            },
            {
                "id": "delete-repository",
                "label": "Delete repository",
                "cli": "aws ecr delete-repository --repository-name <name>",
                "destructive": True,
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("force", "Delete its images too", False, kind="checkbox"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DeleteRepository",
                    build=lambda p: {
                        "repositoryName": p["repositoryName"],
                        "force": bool(p.get("force")),
                    },
                ),
            },
            {
                "id": "batch-delete-image",
                "label": "Delete images",
                "cli": "aws ecr batch-delete-image --repository-name <name> --image-ids …",
                "destructive": True,
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("imageIds", "Image tags or digests", True,
                          placeholder="v1, sha256:… (comma-separated)"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.BatchDeleteImage",
                    build=_ecr_batch_delete,
                ),
            },
            {
                "id": "batch-get-image",
                "label": "Read an image manifest",
                "cli": "aws ecr batch-get-image --repository-name <name> --image-ids …",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("imageIds", "Image tags or digests", True,
                          placeholder="v1, sha256:… (comma-separated)"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.BatchGetImage",
                    build=_ecr_image_ids,
                ),
            },
            {
                "id": "get-repository-policy",
                "label": "Read the repository policy",
                "cli": "aws ecr get-repository-policy --repository-name <name>",
                "params": [field("repositoryName", "Repository name", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.GetRepositoryPolicy",
                    names=("repositoryName",),
                ),
            },
            {
                "id": "set-repository-policy",
                "label": "Write the repository policy",
                "cli": "aws ecr set-repository-policy --repository-name <name> --policy-text <json>",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("policyText", "Policy (JSON)", True, kind="textarea",
                          placeholder='{"Version": "2012-10-17", "Statement": []}'),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.SetRepositoryPolicy",
                    names=("repositoryName", "policyText"),
                ),
            },
            {
                "id": "delete-repository-policy",
                "label": "Delete the repository policy",
                "cli": "aws ecr delete-repository-policy --repository-name <name>",
                "destructive": True,
                "params": [field("repositoryName", "Repository name", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DeleteRepositoryPolicy",
                    names=("repositoryName",),
                ),
            },
            {
                "id": "get-lifecycle-policy",
                "label": "Read the lifecycle policy",
                "cli": "aws ecr get-lifecycle-policy --repository-name <name>",
                "params": [field("repositoryName", "Repository name", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.GetLifecyclePolicy",
                    names=("repositoryName",),
                ),
            },
            {
                "id": "put-lifecycle-policy",
                "label": "Write the lifecycle policy",
                "cli": "aws ecr put-lifecycle-policy --repository-name <name> --lifecycle-policy-text <json>",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("lifecyclePolicyText", "Lifecycle policy (JSON)", True, kind="textarea",
                          placeholder='{"rules": []}'),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.PutLifecyclePolicy",
                    names=("repositoryName", "lifecyclePolicyText"),
                ),
            },
            {
                "id": "delete-lifecycle-policy",
                "label": "Delete the lifecycle policy",
                "cli": "aws ecr delete-lifecycle-policy --repository-name <name>",
                "destructive": True,
                "params": [field("repositoryName", "Repository name", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DeleteLifecyclePolicy",
                    names=("repositoryName",),
                ),
            },
            {
                "id": "list-tags",
                "label": "List tags",
                "cli": "aws ecr list-tags-for-resource --resource-arn <arn>",
                "params": [field("repositoryName", "Repository name", True)],
                "run": _ecr_tags("ListTagsForResource"),
            },
            {
                "id": "tag-resource",
                "label": "Add tags",
                "cli": "aws ecr tag-resource --resource-arn <arn> --tags Key=…,Value=…",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("tags", "Tags", True, placeholder="owner=platform, cost-centre=eng"),
                ],
                "run": _ecr_tags("TagResource"),
            },
            {
                "id": "untag-resource",
                "label": "Remove tags",
                "cli": "aws ecr untag-resource --resource-arn <arn> --tag-keys <key>",
                "destructive": True,
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("tagKeys", "Tag keys", True, placeholder="owner, cost-centre"),
                ],
                "run": _ecr_tags("UntagResource"),
            },
            {
                "id": "put-image-tag-mutability",
                "label": "Change tag mutability",
                "cli": "aws ecr put-image-tag-mutability --repository-name <name> --image-tag-mutability IMMUTABLE",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("imageTagMutability", "Tag mutability", True,
                          placeholder="MUTABLE or IMMUTABLE"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.PutImageTagMutability",
                    build=_ecr_mutability,
                ),
            },
            {
                "id": "put-image-scanning-configuration",
                "label": "Change scan on push",
                "cli": "aws ecr put-image-scanning-configuration --repository-name <name> --image-scanning-configuration scanOnPush=true",
                "params": [
                    field("repositoryName", "Repository name", True),
                    field("scanOnPush", "Scan images on push", False, kind="checkbox"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.PutImageScanningConfiguration",
                    build=_ecr_scanning_configuration,
                ),
            },
            {
                "id": "describe-registry",
                "label": "Read the registry",
                "cli": "aws ecr describe-registry",
                "params": [],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DescribeRegistry"
                ),
            },
            {
                "id": "get-registry-policy",
                "label": "Read the registry policy",
                "cli": "aws ecr get-registry-policy",
                "params": [],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.GetRegistryPolicy"
                ),
            },
            {
                "id": "put-registry-policy",
                "label": "Write the registry policy",
                "cli": "aws ecr put-registry-policy --policy-text <json>",
                "params": [
                    field("policyText", "Policy (JSON)", True, kind="textarea",
                          placeholder='{"Version": "2012-10-17", "Statement": []}'),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.PutRegistryPolicy",
                    build=_ecr_registry_policy,
                ),
            },
            {
                "id": "delete-registry-policy",
                "label": "Delete the registry policy",
                "cli": "aws ecr delete-registry-policy",
                "destructive": True,
                "params": [],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DeleteRegistryPolicy"
                ),
            },
            {
                "id": "describe-pull-through-cache-rules",
                "label": "List pull through cache rules",
                "cli": "aws ecr describe-pull-through-cache-rules",
                "params": [
                    field("ecrRepositoryPrefixes", "Repository prefixes"),
                    field("maxResults", "Max results", False, kind="number"),
                    field("nextToken", "Next token"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DescribePullThroughCacheRules",
                    build=lambda p: {
                        **(
                            {"ecrRepositoryPrefixes": [
                                item.strip()
                                for item in _ecr_text(p, "ecrRepositoryPrefixes").split(",")
                                if item.strip()
                            ]}
                            if _ecr_text(p, "ecrRepositoryPrefixes")
                            else {}
                        ),
                        **({"maxResults": int(p["maxResults"])} if _ecr_text(p, "maxResults") else {}),
                        **({"nextToken": _ecr_text(p, "nextToken")} if _ecr_text(p, "nextToken") else {}),
                    },
                ),
            },
            {
                "id": "create-pull-through-cache-rule",
                "label": "Create pull through cache rule",
                "cli": "aws ecr create-pull-through-cache-rule --ecr-repository-prefix <prefix> --upstream-registry-url <url>",
                "params": [
                    field("ecrRepositoryPrefix", "Repository prefix", True, placeholder="docker"),
                    field("upstreamRegistryUrl", "Upstream registry URL", True, placeholder="registry-1.docker.io"),
                    field("credentialArn", "Credential ARN (Secrets Manager)"),
                    field("customRoleArn", "Custom role ARN"),
                    field("upstreamRepositoryPrefix", "Upstream repository prefix"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.CreatePullThroughCacheRule",
                    build=_ecr_ptc_params,
                ),
            },
            {
                "id": "update-pull-through-cache-rule",
                "label": "Update pull through cache rule",
                "cli": "aws ecr update-pull-through-cache-rule --ecr-repository-prefix <prefix> --credential-arn <arn>",
                "params": [
                    field("ecrRepositoryPrefix", "Repository prefix", True),
                    field("credentialArn", "Credential ARN"),
                    field("customRoleArn", "Custom role ARN"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.UpdatePullThroughCacheRule",
                    build=lambda p: _ecr_ptc_params(p, updating=True),
                ),
            },
            {
                "id": "delete-pull-through-cache-rule",
                "label": "Delete pull through cache rule",
                "cli": "aws ecr delete-pull-through-cache-rule --ecr-repository-prefix <prefix>",
                "destructive": True,
                "params": [field("ecrRepositoryPrefix", "Repository prefix", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DeletePullThroughCacheRule",
                    build=lambda p: {"ecrRepositoryPrefix": p["ecrRepositoryPrefix"]},
                ),
            },
            {
                "id": "validate-pull-through-cache-rule",
                "label": "Validate pull through cache rule",
                "cli": "aws ecr validate-pull-through-cache-rule --ecr-repository-prefix <prefix>",
                "params": [field("ecrRepositoryPrefix", "Repository prefix", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.ValidatePullThroughCacheRule",
                    build=lambda p: {"ecrRepositoryPrefix": p["ecrRepositoryPrefix"]},
                ),
            },
            {
                "id": "describe-repository-creation-templates",
                "label": "List repository creation templates",
                "cli": "aws ecr describe-repository-creation-templates",
                "params": [
                    field("prefixes", "Prefixes"),
                    field("maxResults", "Max results", False, kind="number"),
                    field("nextToken", "Next token"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DescribeRepositoryCreationTemplates",
                    build=lambda p: {
                        **({"prefixes": [
                            item.strip()
                            for item in _ecr_text(p, "prefixes").split(",")
                            if item.strip()
                        ]} if _ecr_text(p, "prefixes") else {}),
                        **({"maxResults": int(p["maxResults"])} if _ecr_text(p, "maxResults") else {}),
                        **({"nextToken": _ecr_text(p, "nextToken")} if _ecr_text(p, "nextToken") else {}),
                    },
                ),
            },
            {
                "id": "create-repository-creation-template",
                "label": "Create repository creation template",
                "cli": "aws ecr create-repository-creation-template --prefix <prefix> --applied-for REPLICATION",
                "params": [
                    field("prefix", "Prefix", True, placeholder="team/"),
                    field("appliedFor", "Applied for", False, default="REPLICATION", placeholder="REPLICATION,PULL_THROUGH_CACHE"),
                    field("description", "Description"),
                    field("imageTagMutability", "Tag mutability", False, placeholder="MUTABLE or IMMUTABLE"),
                    field("encryptionType", "Encryption type", False, placeholder="AES256, KMS or KMS_DSSE"),
                    field("repositoryPolicy", "Repository policy (JSON)", False, kind="textarea"),
                    field("lifecyclePolicy", "Lifecycle policy (JSON)", False, kind="textarea"),
                    field("customRoleArn", "Custom role ARN"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.CreateRepositoryCreationTemplate",
                    build=_ecr_rct_params,
                ),
            },
            {
                "id": "update-repository-creation-template",
                "label": "Update repository creation template",
                "cli": "aws ecr update-repository-creation-template --prefix <prefix> --applied-for REPLICATION",
                "params": [
                    field("prefix", "Prefix", True),
                    field("appliedFor", "Applied for", False, placeholder="REPLICATION,PULL_THROUGH_CACHE"),
                    field("description", "Description"),
                    field("imageTagMutability", "Tag mutability"),
                    field("encryptionType", "Encryption type"),
                    field("repositoryPolicy", "Repository policy (JSON)", False, kind="textarea"),
                    field("lifecyclePolicy", "Lifecycle policy (JSON)", False, kind="textarea"),
                    field("customRoleArn", "Custom role ARN"),
                ],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.UpdateRepositoryCreationTemplate",
                    build=lambda p: _ecr_rct_params(p, updating=True),
                ),
            },
            {
                "id": "delete-repository-creation-template",
                "label": "Delete repository creation template",
                "cli": "aws ecr delete-repository-creation-template --prefix <prefix>",
                "destructive": True,
                "params": [field("prefix", "Prefix", True)],
                "run": _json(
                    "ecr", "AmazonEC2ContainerRegistry_V20150921.DeleteRepositoryCreationTemplate",
                    build=lambda p: {"prefix": p["prefix"]},
                ),
            },
        ],
    },
    "route53": {
        "description": "Hosted zones and record sets: DNS records for public and private zones.",
        "operations": [
            {
                "id": "list-hosted-zones",
                "label": "List hosted zones",
                "cli": "aws route53 list-hosted-zones",
                "params": [
                    field("Marker", "Marker"),
                    field("MaxItems", "Max items", False, kind="number"),
                ],
                "run": _r53_call(
                    "GET",
                    lambda p, _r: (
                        "/hostedzone"
                        + _r53_query(p, (("Marker", "marker"), ("MaxItems", "maxitems"))),
                        "",
                    ),
                ),
            },
            {
                "id": "get-hosted-zone",
                "label": "Get hosted zone",
                "cli": "aws route53 get-hosted-zone --id <zone-id>",
                "params": [field("HostedZoneId", "Hosted zone ID", True)],
                "run": _r53_call("GET", _r53_zone_path),
            },
            {
                "id": "create-hosted-zone",
                "label": "Create hosted zone",
                "cli": "aws route53 create-hosted-zone --name <domain> --caller-reference <ref>",
                "params": [
                    field("Name", "Domain name", True, placeholder="example.com"),
                    field("CallerReference", "Caller reference"),
                    field("Comment", "Description"),
                    field("PrivateZone", "Private hosted zone", False, kind="checkbox"),
                    field("VpcId", "VPC ID"),
                    field("VpcRegion", "VPC Region"),
                ],
                "run": _r53_call("POST", _r53_create_zone),
            },
            {
                "id": "update-hosted-zone-comment",
                "label": "Update hosted zone comment",
                "cli": "aws route53 update-hosted-zone-comment --id <zone-id> --comment <text>",
                "params": [
                    field("HostedZoneId", "Hosted zone ID", True),
                    field("Comment", "Description"),
                ],
                "run": _r53_call("POST", _r53_update_zone_comment),
            },
            {
                "id": "delete-hosted-zone",
                "label": "Delete hosted zone",
                "cli": "aws route53 delete-hosted-zone --id <zone-id>",
                "destructive": True,
                "params": [field("HostedZoneId", "Hosted zone ID", True)],
                "run": _r53_call("DELETE", _r53_zone_path),
            },
            {
                "id": "list-resource-record-sets",
                "label": "List record sets",
                "cli": "aws route53 list-resource-record-sets --hosted-zone-id <zone-id>",
                "params": [
                    field("HostedZoneId", "Hosted zone ID", True),
                    field("Name", "Start record name"),
                    field("Type", "Start record type"),
                    field("Identifier", "Start record identifier"),
                    field("MaxItems", "Max items", False, kind="number"),
                ],
                "run": _r53_call("GET", _r53_list_records),
            },
            {
                "id": "change-resource-record-sets",
                "label": "Create, update or delete a record",
                "cli": "aws route53 change-resource-record-sets --hosted-zone-id <zone-id> --change-batch <json>",
                "params": [
                    field("HostedZoneId", "Hosted zone ID", True),
                    field("Action", "Action", False, default="UPSERT", placeholder="CREATE, UPSERT or DELETE"),
                    field("Comment", "Change comment"),
                    field("Name", "Record name", placeholder="www.example.com."),
                    field("Type", "Record type", False, default="A"),
                    field("TTL", "TTL", False, kind="number"),
                    field("Values", "Values", False, kind="textarea", placeholder="One value per line"),
                    field("AliasDNSName", "Alias DNS name"),
                    field("AliasHostedZoneId", "Alias hosted zone ID"),
                    field("EvaluateTargetHealth", "Evaluate target health", False, kind="checkbox"),
                    field("SetIdentifier", "Set identifier"),
                    field("Weight", "Weight", False, kind="number"),
                    field("Region", "Latency Region"),
                    field("Failover", "Failover", placeholder="PRIMARY or SECONDARY"),
                    field("MultiValueAnswer", "Multivalue answer", False, kind="checkbox"),
                    field("HealthCheckId", "Health check ID"),
                    field("GeoContinentCode", "Continent code"),
                    field("GeoCountryCode", "Country code"),
                    field("GeoSubdivisionCode", "Subdivision code"),
                    field("CidrCollectionId", "CIDR collection ID"),
                    field("CidrLocationName", "CIDR location name"),
                    field("RecordSetJson", "Record set JSON", False, kind="textarea"),
                ],
                "run": _r53_call("POST", _r53_change_path),
            },
            {
                "id": "get-change",
                "label": "Get change status",
                "cli": "aws route53 get-change --id <change-id>",
                "params": [field("ChangeId", "Change ID", True)],
                "run": _r53_call("GET", _r53_change_id),
            },
            {
                "id": "list-tags-for-resource",
                "label": "List tags for resource",
                "cli": "aws route53 list-tags-for-resource --resource-type hostedzone --resource-id <zone-id>",
                "params": [
                    field("ResourceType", "Resource type", False, default="hostedzone"),
                    field("ResourceId", "Resource ID", True),
                ],
                "run": _r53_call("GET", _r53_tags_path),
            },
            {
                "id": "change-tags-for-resource",
                "label": "Change tags for resource",
                "cli": "aws route53 change-tags-for-resource --resource-type hostedzone --resource-id <zone-id> --add-tags Key=…,Value=…",
                "params": [
                    field("ResourceType", "Resource type", False, default="hostedzone"),
                    field("ResourceId", "Resource ID", True),
                    field("AddTags", "Tags to add", placeholder="env=ops, team=platform"),
                    field("RemoveTagKeys", "Tag keys to remove", placeholder="env, team"),
                ],
                "run": _r53_call("POST", _r53_change_tags),
            },
        ],
    },
    "s3tables": {
        "description": "S3 Tables: table buckets, namespaces and Iceberg tables.",
        "operations": [
            {
                "id": "list-table-buckets",
                "label": "List table buckets",
                "cli": "aws s3tables list-table-buckets",
                "params": [],
                "run": _rest_child("s3tables", "GET", "/buckets"),
            },
            {
                "id": "create-table-bucket",
                "label": "Create table bucket",
                "cli": "aws s3tables create-table-bucket --name <name>",
                "params": [
                    field("name", "Table bucket name", True),
                    field("encryptionType", "Encryption algorithm", False, placeholder="AES256 or aws:kms"),
                    field("storageClass", "Storage class", False, placeholder="STANDARD or INTELLIGENT_TIERING"),
                ],
                "run": _rest_child("s3tables", "PUT", "/buckets", build=_s3tables_bucket_body),
            },
            {
                "id": "get-table-bucket",
                "label": "Read a table bucket",
                "cli": "aws s3tables get-table-bucket --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/buckets/{tableBucketARN}",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "delete-table-bucket",
                "label": "Delete table bucket",
                "cli": "aws s3tables delete-table-bucket --table-bucket-arn <arn>",
                "destructive": True,
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "DELETE", "/buckets/{tableBucketARN}",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "create-namespace",
                "label": "Create namespace",
                "cli": "aws s3tables create-namespace --table-bucket-arn <arn> --namespace <namespace>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/namespaces/{tableBucketARN}",
                    quote_params=("tableBucketARN",), build=_s3tables_namespace_body,
                ),
            },
            {
                "id": "list-namespaces",
                "label": "List namespaces",
                "cli": "aws s3tables list-namespaces --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/namespaces/{tableBucketARN}",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "get-namespace",
                "label": "Read a namespace",
                "cli": "aws s3tables get-namespace --table-bucket-arn <arn> --namespace <namespace>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/namespaces/{tableBucketARN}/{namespace}",
                    quote_params=("tableBucketARN", "namespace"),
                ),
            },
            {
                "id": "delete-namespace",
                "label": "Delete namespace",
                "cli": "aws s3tables delete-namespace --table-bucket-arn <arn> --namespace <namespace>",
                "destructive": True,
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                ],
                "run": _rest_child(
                    "s3tables", "DELETE", "/namespaces/{tableBucketARN}/{namespace}",
                    quote_params=("tableBucketARN", "namespace"),
                ),
            },
            {
                "id": "create-table",
                "label": "Create table",
                "cli": "aws s3tables create-table --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                    field("format", "Format", False, default="ICEBERG"),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/tables/{tableBucketARN}/{namespace}",
                    quote_params=("tableBucketARN", "namespace"), build=_s3tables_table_body,
                ),
            },
            {
                "id": "list-tables",
                "label": "List tables",
                "cli": "aws s3tables list-tables --table-bucket-arn <arn>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace"),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}",
                    quote_params=("tableBucketARN",), query=("namespace",),
                ),
            },
            {
                "id": "get-table",
                "label": "Read a table",
                "cli": "aws s3tables get-table --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/get-table",
                    query=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "delete-table",
                "label": "Delete table",
                "cli": "aws s3tables delete-table --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "destructive": True,
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "DELETE", "/tables/{tableBucketARN}/{namespace}/{name}",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "get-table-metadata-location",
                "label": "Read metadata location",
                "cli": "aws s3tables get-table-metadata-location --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}/{namespace}/{name}/metadata-location",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },

            {
                "id": "rename-table",
                "label": "Rename table",
                "cli": "aws s3tables rename-table --table-bucket-arn <arn> --namespace <ns> --name <name> --new-name <new>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                    field("newName", "New table name", True),
                    field("newNamespaceName", "New namespace"),
                    field("versionToken", "Version token"),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/tables/{tableBucketARN}/{namespace}/{name}/rename",
                    quote_params=("tableBucketARN", "namespace", "name"), build=_s3tables_rename_body,
                ),
            },
            {
                "id": "get-table-bucket-encryption",
                "label": "Read table bucket encryption",
                "cli": "aws s3tables get-table-bucket-encryption --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/buckets/{tableBucketARN}/encryption",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "put-table-bucket-encryption",
                "label": "Set table bucket encryption",
                "cli": "aws s3tables put-table-bucket-encryption --table-bucket-arn <arn> --encryption-configuration sseAlgorithm=AES256",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("sseAlgorithm", "SSE algorithm", True, placeholder="AES256 or aws:kms"),
                    field("kmsKeyArn", "KMS key ARN"),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/buckets/{tableBucketARN}/encryption",
                    quote_params=("tableBucketARN",), build=_s3tables_encryption_body,
                ),
            },
            {
                "id": "delete-table-bucket-encryption",
                "label": "Reset table bucket encryption",
                "cli": "aws s3tables delete-table-bucket-encryption --table-bucket-arn <arn>",
                "destructive": True,
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "DELETE", "/buckets/{tableBucketARN}/encryption",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "get-table-bucket-maintenance-configuration",
                "label": "Read table bucket maintenance",
                "cli": "aws s3tables get-table-bucket-maintenance-configuration --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/buckets/{tableBucketARN}/maintenance",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "put-table-bucket-maintenance-configuration",
                "label": "Set table bucket maintenance",
                "cli": "aws s3tables put-table-bucket-maintenance-configuration --table-bucket-arn <arn> --type <type> --value <json>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("kind", "Maintenance type", True, placeholder="icebergUnreferencedFileRemoval"),
                    field("valueJson", "Value (JSON)", True, kind="textarea", placeholder='{"status": "enabled"}'),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/buckets/{tableBucketARN}/maintenance/{kind}",
                    quote_params=("tableBucketARN", "kind"), build=_s3tables_maintenance_body,
                ),
            },
            {
                "id": "get-table-bucket-policy",
                "label": "Read table bucket policy",
                "cli": "aws s3tables get-table-bucket-policy --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/buckets/{tableBucketARN}/policy",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "put-table-bucket-policy",
                "label": "Write table bucket policy",
                "cli": "aws s3tables put-table-bucket-policy --table-bucket-arn <arn> --resource-policy <json>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("resourcePolicy", "Resource policy (JSON)", True, kind="textarea"),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/buckets/{tableBucketARN}/policy",
                    quote_params=("tableBucketARN",), build=_s3tables_policy_body,
                ),
            },
            {
                "id": "delete-table-bucket-policy",
                "label": "Delete table bucket policy",
                "cli": "aws s3tables delete-table-bucket-policy --table-bucket-arn <arn>",
                "destructive": True,
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "DELETE", "/buckets/{tableBucketARN}/policy",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "get-table-bucket-storage-class",
                "label": "Read table bucket storage class",
                "cli": "aws s3tables get-table-bucket-storage-class --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/buckets/{tableBucketARN}/storage-class",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "put-table-bucket-storage-class",
                "label": "Set table bucket storage class",
                "cli": "aws s3tables put-table-bucket-storage-class --table-bucket-arn <arn> --storage-class-configuration storageClass=STANDARD",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("storageClass", "Storage class", True, placeholder="STANDARD or INTELLIGENT_TIERING"),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/buckets/{tableBucketARN}/storage-class",
                    quote_params=("tableBucketARN",), build=_s3tables_storage_body,
                ),
            },
            {
                "id": "get-table-bucket-metrics-configuration",
                "label": "Read table bucket metrics configuration",
                "cli": "aws s3tables get-table-bucket-metrics-configuration --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/buckets/{tableBucketARN}/metrics",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "put-table-bucket-metrics-configuration",
                "label": "Enable table bucket metrics",
                "cli": "aws s3tables put-table-bucket-metrics-configuration --table-bucket-arn <arn>",
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "PUT", "/buckets/{tableBucketARN}/metrics",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "delete-table-bucket-metrics-configuration",
                "label": "Disable table bucket metrics",
                "cli": "aws s3tables delete-table-bucket-metrics-configuration --table-bucket-arn <arn>",
                "destructive": True,
                "params": [field("tableBucketARN", "Table bucket ARN", True)],
                "run": _rest_child(
                    "s3tables", "DELETE", "/buckets/{tableBucketARN}/metrics",
                    quote_params=("tableBucketARN",),
                ),
            },
            {
                "id": "get-table-encryption",
                "label": "Read table encryption",
                "cli": "aws s3tables get-table-encryption --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}/{namespace}/{name}/encryption",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "get-table-storage-class",
                "label": "Read table storage class",
                "cli": "aws s3tables get-table-storage-class --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}/{namespace}/{name}/storage-class",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "get-table-maintenance-configuration",
                "label": "Read table maintenance",
                "cli": "aws s3tables get-table-maintenance-configuration --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}/{namespace}/{name}/maintenance",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "put-table-maintenance-configuration",
                "label": "Set table maintenance",
                "cli": "aws s3tables put-table-maintenance-configuration --table-bucket-arn <arn> --namespace <ns> --name <name> --type <type> --value <json>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                    field("kind", "Maintenance type", True, placeholder="icebergCompaction"),
                    field("valueJson", "Value (JSON)", True, kind="textarea", placeholder='{"status": "enabled"}'),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/tables/{tableBucketARN}/{namespace}/{name}/maintenance/{kind}",
                    quote_params=("tableBucketARN", "namespace", "name", "kind"),
                    build=_s3tables_maintenance_body,
                ),
            },
            {
                "id": "get-table-maintenance-job-status",
                "label": "Read table maintenance job status",
                "cli": "aws s3tables get-table-maintenance-job-status --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}/{namespace}/{name}/maintenance-job-status",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "get-table-policy",
                "label": "Read table policy",
                "cli": "aws s3tables get-table-policy --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "GET", "/tables/{tableBucketARN}/{namespace}/{name}/policy",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "put-table-policy",
                "label": "Write table policy",
                "cli": "aws s3tables put-table-policy --table-bucket-arn <arn> --namespace <ns> --name <name> --resource-policy <json>",
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                    field("resourcePolicy", "Resource policy (JSON)", True, kind="textarea"),
                ],
                "run": _rest_child(
                    "s3tables", "PUT", "/tables/{tableBucketARN}/{namespace}/{name}/policy",
                    quote_params=("tableBucketARN", "namespace", "name"), build=_s3tables_policy_body,
                ),
            },
            {
                "id": "delete-table-policy",
                "label": "Delete table policy",
                "cli": "aws s3tables delete-table-policy --table-bucket-arn <arn> --namespace <ns> --name <name>",
                "destructive": True,
                "params": [
                    field("tableBucketARN", "Table bucket ARN", True),
                    field("namespace", "Namespace", True),
                    field("name", "Table name", True),
                ],
                "run": _rest_child(
                    "s3tables", "DELETE", "/tables/{tableBucketARN}/{namespace}/{name}/policy",
                    quote_params=("tableBucketARN", "namespace", "name"),
                ),
            },
            {
                "id": "tag-resource",
                "label": "Tag resource",
                "cli": "aws s3tables tag-resource --resource-arn <arn> --tags key=value",
                "params": [
                    field("resourceArn", "Resource ARN", True),
                    field("tags", "Tags", True, placeholder="key=value, key2=value2"),
                ],
                "run": _rest_child(
                    "s3tables", "POST", "/tag/{resourceArn}",
                    quote_params=("resourceArn",), build=_s3tables_tag_body,
                ),
            },
            {
                "id": "list-tags-for-resource",
                "label": "List tags",
                "cli": "aws s3tables list-tags-for-resource --resource-arn <arn>",
                "params": [field("resourceArn", "Resource ARN", True)],
                "run": _rest_child(
                    "s3tables", "GET", "/tag/{resourceArn}",
                    quote_params=("resourceArn",),
                ),
            },
            {
                "id": "untag-resource",
                "label": "Untag resource",
                "cli": "aws s3tables untag-resource --resource-arn <arn> --tag-keys key1,key2",
                "destructive": True,
                "params": [
                    field("resourceArn", "Resource ARN", True),
                    field("tagKeys", "Tag keys", True, placeholder="key1, key2"),
                ],
                "run": _rest_child(
                    "s3tables", "DELETE", "/tag/{resourceArn}",
                    quote_params=("resourceArn",), list_query=("tagKeys",),
                ),
            },
        ],
    },
    "s3files": {
        "description": "S3 Files: file systems, mount targets, access points, policies and synchronization.",
        "operations": [
            {
                "id": "list-file-systems",
                "label": "List file systems",
                "cli": "aws s3files list-file-systems",
                "params": [field("bucket", "Bucket")],
                "run": _rest_child("s3files", "GET", "/file-systems", query=("bucket",)),
            },
            {
                "id": "create-file-system",
                "label": "Create file system",
                "cli": "aws s3files create-file-system --bucket <bucket> --role-arn <arn>",
                "params": [
                    field("bucket", "Bucket", True),
                    field("roleArn", "Role ARN", True),
                    field("name", "Name"),
                    field("prefix", "Prefix"),
                    field("kmsKeyId", "KMS key ID"),
                ],
                "run": _rest_child(
                    "s3files", "PUT", "/file-systems", build=_s3files_file_system_body,
                ),
            },
            {
                "id": "get-file-system",
                "label": "Read a file system",
                "cli": "aws s3files get-file-system --file-system-id <id>",
                "params": [field("fileSystemId", "File system ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/file-systems/{fileSystemId}",
                    quote_params=("fileSystemId",),
                ),
            },
            {
                "id": "delete-file-system",
                "label": "Delete file system",
                "cli": "aws s3files delete-file-system --file-system-id <id>",
                "destructive": True,
                "params": [field("fileSystemId", "File system ID", True)],
                "run": _rest_child(
                    "s3files", "DELETE", "/file-systems/{fileSystemId}",
                    quote_params=("fileSystemId",),
                ),
            },
            {
                "id": "create-mount-target",
                "label": "Create mount target",
                "cli": "aws s3files create-mount-target --file-system-id <id> --subnet-id <subnet>",
                "params": [
                    field("fileSystemId", "File system ID", True),
                    field("subnetId", "Subnet ID", True),
                    field("securityGroups", "Security groups", False, placeholder="sg-1, sg-2"),
                    field("ipv4Address", "IPv4 address"),
                ],
                "run": _rest_child(
                    "s3files", "PUT", "/mount-targets", build=_s3files_mount_body,
                ),
            },
            {
                "id": "get-mount-target",
                "label": "Read a mount target",
                "cli": "aws s3files get-mount-target --mount-target-id <id>",
                "params": [field("mountTargetId", "Mount target ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/mount-targets/{mountTargetId}",
                    quote_params=("mountTargetId",),
                ),
            },
            {
                "id": "list-mount-targets",
                "label": "List mount targets",
                "cli": "aws s3files list-mount-targets --file-system-id <id>",
                "params": [field("fileSystemId", "File system ID")],
                "run": _rest_child(
                    "s3files", "GET", "/mount-targets", query=("fileSystemId",),
                ),
            },
            {
                "id": "update-mount-target",
                "label": "Update mount target",
                "cli": "aws s3files update-mount-target --mount-target-id <id> --security-groups sg-1",
                "params": [
                    field("mountTargetId", "Mount target ID", True),
                    field("securityGroups", "Security groups", True, placeholder="sg-1, sg-2"),
                ],
                "run": _rest_child(
                    "s3files", "PUT", "/mount-targets/{mountTargetId}",
                    quote_params=("mountTargetId",), build=_s3files_mount_body,
                ),
            },
            {
                "id": "delete-mount-target",
                "label": "Delete mount target",
                "cli": "aws s3files delete-mount-target --mount-target-id <id>",
                "destructive": True,
                "params": [field("mountTargetId", "Mount target ID", True)],
                "run": _rest_child(
                    "s3files", "DELETE", "/mount-targets/{mountTargetId}",
                    quote_params=("mountTargetId",),
                ),
            },
            {
                "id": "create-access-point",
                "label": "Create access point",
                "cli": "aws s3files create-access-point --file-system-id <id>",
                "params": [
                    field("fileSystemId", "File system ID", True),
                    field("name", "Name"),
                ],
                "run": _rest_child(
                    "s3files", "PUT", "/access-points", build=_s3files_access_point_body,
                ),
            },
            {
                "id": "get-access-point",
                "label": "Read an access point",
                "cli": "aws s3files get-access-point --access-point-id <id>",
                "params": [field("accessPointId", "Access point ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/access-points/{accessPointId}",
                    quote_params=("accessPointId",),
                ),
            },
            {
                "id": "list-access-points",
                "label": "List access points",
                "cli": "aws s3files list-access-points --file-system-id <id>",
                "params": [field("fileSystemId", "File system ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/access-points", query=("fileSystemId",),
                ),
            },
            {
                "id": "delete-access-point",
                "label": "Delete access point",
                "cli": "aws s3files delete-access-point --access-point-id <id>",
                "destructive": True,
                "params": [field("accessPointId", "Access point ID", True)],
                "run": _rest_child(
                    "s3files", "DELETE", "/access-points/{accessPointId}",
                    quote_params=("accessPointId",),
                ),
            },
            {
                "id": "get-file-system-policy",
                "label": "Read file system policy",
                "cli": "aws s3files get-file-system-policy --file-system-id <id>",
                "params": [field("fileSystemId", "File system ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/file-systems/{fileSystemId}/policy",
                    quote_params=("fileSystemId",),
                ),
            },
            {
                "id": "put-file-system-policy",
                "label": "Write file system policy",
                "cli": "aws s3files put-file-system-policy --file-system-id <id> --policy <json>",
                "params": [
                    field("fileSystemId", "File system ID", True),
                    field("policy", "Policy (JSON)", True, kind="textarea"),
                ],
                "run": _rest_child(
                    "s3files", "PUT", "/file-systems/{fileSystemId}/policy",
                    quote_params=("fileSystemId",), build=_s3files_policy_body,
                ),
            },
            {
                "id": "delete-file-system-policy",
                "label": "Delete file system policy",
                "cli": "aws s3files delete-file-system-policy --file-system-id <id>",
                "destructive": True,
                "params": [field("fileSystemId", "File system ID", True)],
                "run": _rest_child(
                    "s3files", "DELETE", "/file-systems/{fileSystemId}/policy",
                    quote_params=("fileSystemId",),
                ),
            },
            {
                "id": "get-synchronization-configuration",
                "label": "Read synchronization configuration",
                "cli": "aws s3files get-synchronization-configuration --file-system-id <id>",
                "params": [field("fileSystemId", "File system ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/file-systems/{fileSystemId}/synchronization-configuration",
                    quote_params=("fileSystemId",),
                ),
            },
            {
                "id": "put-synchronization-configuration",
                "label": "Write synchronization configuration",
                "cli": "aws s3files put-synchronization-configuration --file-system-id <id> --expiration-data-rules <json> --import-data-rules <json>",
                "params": [
                    field("fileSystemId", "File system ID", True),
                    field("expirationDataRulesJson", "Expiration data rules (JSON)", True, kind="textarea", default="[]"),
                    field("importDataRulesJson", "Import data rules (JSON)", True, kind="textarea", default="[]"),
                ],
                "run": _rest_child(
                    "s3files", "PUT", "/file-systems/{fileSystemId}/synchronization-configuration",
                    quote_params=("fileSystemId",), build=_s3files_sync_body,
                ),
            },
            {
                "id": "tag-resource",
                "label": "Tag resource",
                "cli": "aws s3files tag-resource --resource-id <id> --tags key=value",
                "params": [
                    field("resourceId", "Resource ID", True),
                    field("tags", "Tags", True, placeholder="key=value, key2=value2"),
                ],
                "run": _rest_child(
                    "s3files", "POST", "/resource-tags/{resourceId}",
                    quote_params=("resourceId",), build=_s3files_tag_body,
                ),
            },
            {
                "id": "list-tags-for-resource",
                "label": "List tags",
                "cli": "aws s3files list-tags-for-resource --resource-id <id>",
                "params": [field("resourceId", "Resource ID", True)],
                "run": _rest_child(
                    "s3files", "GET", "/resource-tags/{resourceId}",
                    quote_params=("resourceId",),
                ),
            },
            {
                "id": "untag-resource",
                "label": "Untag resource",
                "cli": "aws s3files untag-resource --resource-id <id> --tag-keys key1,key2",
                "destructive": True,
                "params": [
                    field("resourceId", "Resource ID", True),
                    field("tagKeys", "Tag keys", True, placeholder="key1, key2"),
                ],
                "run": _rest_child(
                    "s3files", "DELETE", "/resource-tags/{resourceId}",
                    quote_params=("resourceId",), list_query=("tagKeys",),
                ),
            },
        ],
    },
    "elasticache": {
        "description": "In-memory caches: clusters, replication groups, serverless caches and their supporting groups, users and snapshots.",
        "operations": [
            {
                "id": "describe-cache-clusters",
                "label": "Describe cache clusters",
                "cli": "aws elasticache describe-cache-clusters",
                "params": [
                    field("CacheClusterId", "Cache cluster ID"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeCacheClusters",
                    names=("CacheClusterId", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "create-cache-cluster",
                "label": "Create cache cluster",
                "cli": "aws elasticache create-cache-cluster --cache-cluster-id <id> --engine <engine>",
                "params": [
                    field("CacheClusterId", "Cache cluster ID", True),
                    field("Engine", "Engine", False, default="redis"),
                    field("EngineVersion", "Engine version"),
                    field("CacheNodeType", "Node type", False, default="cache.t3.micro"),
                    field("NumCacheNodes", "Number of nodes", False, kind="number", default="1"),
                    field("CacheSubnetGroupName", "Subnet group"),
                    field("CacheParameterGroupName", "Parameter group"),
                    field("SecurityGroupIds", "Security group IDs (comma separated)"),
                    field("PreferredAvailabilityZone", "Availability Zone"),
                    field("PreferredMaintenanceWindow", "Maintenance window"),
                    field("AutoMinorVersionUpgrade", "Auto minor version upgrade", False, kind="boolean", default="true"),
                    field("SnapshotRetentionLimit", "Snapshot retention limit", False, kind="number"),
                    field("SnapshotWindow", "Snapshot window"),
                    field("AuthToken", "Auth token", False, kind="password"),
                    field("TransitEncryptionEnabled", "Transit encryption", False, kind="boolean"),
                    field("NetworkType", "Network type", False, default="ipv4"),
                    field("IpDiscovery", "IP discovery"),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateCacheCluster",
                    names=(
                        "CacheClusterId", "Engine", "EngineVersion", "CacheNodeType",
                        "NumCacheNodes", "CacheSubnetGroupName", "CacheParameterGroupName",
                        "SecurityGroupIds", "PreferredAvailabilityZone",
                        "PreferredMaintenanceWindow", "AutoMinorVersionUpgrade",
                        "SnapshotRetentionLimit", "SnapshotWindow", "AuthToken",
                        "TransitEncryptionEnabled", "NetworkType", "IpDiscovery", "Tags",
                    ),
                    transform=_ec_transform(lists=("SecurityGroupIds",), tags=True),
                ),
            },
            {
                "id": "modify-cache-cluster",
                "label": "Modify cache cluster",
                "cli": "aws elasticache modify-cache-cluster --cache-cluster-id <id>",
                "params": [
                    field("CacheClusterId", "Cache cluster ID", True),
                    field("CacheNodeType", "Node type"),
                    field("EngineVersion", "Engine version"),
                    field("NumCacheNodes", "Number of nodes", False, kind="number"),
                    field("CacheParameterGroupName", "Parameter group"),
                    field("SecurityGroupIds", "Security group IDs (comma separated)"),
                    field("PreferredMaintenanceWindow", "Maintenance window"),
                    field("SnapshotRetentionLimit", "Snapshot retention limit", False, kind="number"),
                    field("SnapshotWindow", "Snapshot window"),
                    field("AutoMinorVersionUpgrade", "Auto minor version upgrade", False, kind="boolean"),
                    field("NotificationTopicArn", "Notification topic ARN"),
                    field("NotificationTopicStatus", "Notification topic status"),
                    field("TransitEncryptionEnabled", "Transit encryption", False, kind="boolean"),
                    field("IpDiscovery", "IP discovery"),
                ],
                "run": _ec_query(
                    "ModifyCacheCluster",
                    names=(
                        "CacheClusterId", "CacheNodeType", "EngineVersion",
                        "NumCacheNodes", "CacheParameterGroupName", "SecurityGroupIds",
                        "PreferredMaintenanceWindow", "SnapshotRetentionLimit",
                        "SnapshotWindow", "AutoMinorVersionUpgrade",
                        "NotificationTopicArn", "NotificationTopicStatus",
                        "TransitEncryptionEnabled", "IpDiscovery",
                    ),
                    transform=_ec_transform(lists=("SecurityGroupIds",)),
                ),
            },
            {
                "id": "reboot-cache-cluster",
                "label": "Reboot cache cluster",
                "cli": "aws elasticache reboot-cache-cluster --cache-cluster-id <id>",
                "params": [field("CacheClusterId", "Cache cluster ID", True)],
                "run": _ec_query("RebootCacheCluster", names=("CacheClusterId",)),
            },
            {
                "id": "delete-cache-cluster",
                "label": "Delete cache cluster",
                "cli": "aws elasticache delete-cache-cluster --cache-cluster-id <id>",
                "destructive": True,
                "params": [field("CacheClusterId", "Cache cluster ID", True)],
                "run": _ec_query("DeleteCacheCluster", names=("CacheClusterId",)),
            },
            {
                "id": "describe-replication-groups",
                "label": "Describe replication groups",
                "cli": "aws elasticache describe-replication-groups",
                "params": [
                    field("ReplicationGroupId", "Replication group ID"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeReplicationGroups",
                    names=("ReplicationGroupId", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "create-replication-group",
                "label": "Create replication group",
                "cli": "aws elasticache create-replication-group --replication-group-id <id> --replication-group-description <text>",
                "params": [
                    field("ReplicationGroupId", "Replication group ID", True),
                    field("ReplicationGroupDescription", "Description", True),
                    field("Engine", "Engine", False, default="redis"),
                    field("EngineVersion", "Engine version"),
                    field("CacheNodeType", "Node type", False, default="cache.t3.micro"),
                    field("NumNodeGroups", "Number of shards", False, kind="number"),
                    field("ReplicasPerNodeGroup", "Replicas per shard", False, kind="number"),
                    field("NumCacheClusters", "Number of cache clusters", False, kind="number"),
                    field("NodeGroupConfiguration", "Node group configuration (JSON array)", False, kind="textarea"),
                    field("ClusterMode", "Cluster mode", False, placeholder="enabled or disabled"),
                    field("AutomaticFailoverEnabled", "Automatic failover", False, kind="boolean"),
                    field("MultiAZEnabled", "Multi-AZ", False, kind="boolean"),
                    field("CacheSubnetGroupName", "Subnet group"),
                    field("CacheParameterGroupName", "Parameter group"),
                    field("SecurityGroupIds", "Security group IDs (comma separated)"),
                    field("UserGroupIds", "User group IDs (comma separated)"),
                    field("PreferredMaintenanceWindow", "Maintenance window"),
                    field("AutoMinorVersionUpgrade", "Auto minor version upgrade", False, kind="boolean", default="true"),
                    field("SnapshotRetentionLimit", "Snapshot retention limit", False, kind="number"),
                    field("SnapshotWindow", "Snapshot window"),
                    field("AuthToken", "Auth token", False, kind="password"),
                    field("TransitEncryptionEnabled", "Transit encryption", False, kind="boolean"),
                    field("TransitEncryptionMode", "Transit encryption mode"),
                    field("AtRestEncryptionEnabled", "At-rest encryption", False, kind="boolean"),
                    field("KmsKeyId", "KMS key ID"),
                    field("NetworkType", "Network type", False, default="ipv4"),
                    field("IpDiscovery", "IP discovery"),
                    field("DataTieringEnabled", "Data tiering", False, kind="boolean"),
                    field("Durability", "Durability"),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateReplicationGroup",
                    names=(
                        "ReplicationGroupId", "ReplicationGroupDescription", "Engine",
                        "EngineVersion", "CacheNodeType", "NumNodeGroups",
                        "ReplicasPerNodeGroup", "NumCacheClusters",
                        "NodeGroupConfiguration", "ClusterMode",
                        "AutomaticFailoverEnabled", "MultiAZEnabled",
                        "CacheSubnetGroupName", "CacheParameterGroupName",
                        "SecurityGroupIds", "UserGroupIds",
                        "PreferredMaintenanceWindow", "AutoMinorVersionUpgrade",
                        "SnapshotRetentionLimit", "SnapshotWindow", "AuthToken",
                        "TransitEncryptionEnabled", "TransitEncryptionMode",
                        "AtRestEncryptionEnabled", "KmsKeyId", "NetworkType",
                        "IpDiscovery", "DataTieringEnabled", "Durability", "Tags",
                    ),
                    transform=_ec_transform(
                        lists=("SecurityGroupIds", "UserGroupIds"),
                        tags=True,
                        node_groups=True,
                    ),
                ),
            },
            {
                "id": "modify-replication-group",
                "label": "Modify replication group",
                "cli": "aws elasticache modify-replication-group --replication-group-id <id>",
                "params": [
                    field("ReplicationGroupId", "Replication group ID", True),
                    field("ReplicationGroupDescription", "Description"),
                    field("CacheNodeType", "Node type"),
                    field("EngineVersion", "Engine version"),
                    field("CacheParameterGroupName", "Parameter group"),
                    field("SecurityGroupIds", "Security group IDs (comma separated)"),
                    field("PreferredMaintenanceWindow", "Maintenance window"),
                    field("AutoMinorVersionUpgrade", "Auto minor version upgrade", False, kind="boolean"),
                    field("SnapshotRetentionLimit", "Snapshot retention limit", False, kind="number"),
                    field("SnapshotWindow", "Snapshot window"),
                    field("AutomaticFailoverEnabled", "Automatic failover", False, kind="boolean"),
                    field("MultiAZEnabled", "Multi-AZ", False, kind="boolean"),
                    field("AuthToken", "Auth token", False, kind="password"),
                    field("AuthTokenUpdateStrategy", "Auth token update strategy"),
                    field("ClusterMode", "Cluster mode"),
                    field("TransitEncryptionEnabled", "Transit encryption", False, kind="boolean"),
                    field("TransitEncryptionMode", "Transit encryption mode"),
                    field("UserGroupIdsToAdd", "User groups to add (comma separated)"),
                    field("UserGroupIdsToRemove", "User groups to remove (comma separated)"),
                    field("NotificationTopicArn", "Notification topic ARN"),
                    field("NotificationTopicStatus", "Notification topic status"),
                    field("IpDiscovery", "IP discovery"),
                ],
                "run": _ec_query(
                    "ModifyReplicationGroup",
                    names=(
                        "ReplicationGroupId", "ReplicationGroupDescription",
                        "CacheNodeType", "EngineVersion", "CacheParameterGroupName",
                        "SecurityGroupIds", "PreferredMaintenanceWindow",
                        "AutoMinorVersionUpgrade", "SnapshotRetentionLimit",
                        "SnapshotWindow", "AutomaticFailoverEnabled",
                        "MultiAZEnabled", "AuthToken", "AuthTokenUpdateStrategy",
                        "ClusterMode", "TransitEncryptionEnabled",
                        "TransitEncryptionMode", "UserGroupIdsToAdd",
                        "UserGroupIdsToRemove", "NotificationTopicArn",
                        "NotificationTopicStatus", "IpDiscovery",
                    ),
                    transform=_ec_transform(
                        lists=("SecurityGroupIds", "UserGroupIdsToAdd", "UserGroupIdsToRemove")
                    ),
                ),
            },
            {
                "id": "increase-replica-count",
                "label": "Increase replica count",
                "cli": "aws elasticache increase-replica-count --replication-group-id <id> --new-replica-count <n>",
                "params": [
                    field("ReplicationGroupId", "Replication group ID", True),
                    field("NewReplicaCount", "New replica count", True, kind="number"),
                    field("ApplyImmediately", "Apply immediately", False, kind="boolean"),
                ],
                "run": _ec_query(
                    "IncreaseReplicaCount",
                    names=("ReplicationGroupId", "NewReplicaCount", "ApplyImmediately"),
                ),
            },
            {
                "id": "decrease-replica-count",
                "label": "Decrease replica count",
                "cli": "aws elasticache decrease-replica-count --replication-group-id <id> --new-replica-count <n>",
                "params": [
                    field("ReplicationGroupId", "Replication group ID", True),
                    field("NewReplicaCount", "New replica count", True, kind="number"),
                    field("ApplyImmediately", "Apply immediately", False, kind="boolean"),
                ],
                "run": _ec_query(
                    "DecreaseReplicaCount",
                    names=("ReplicationGroupId", "NewReplicaCount", "ApplyImmediately"),
                ),
            },
            {
                "id": "delete-replication-group",
                "label": "Delete replication group",
                "cli": "aws elasticache delete-replication-group --replication-group-id <id>",
                "destructive": True,
                "params": [field("ReplicationGroupId", "Replication group ID", True)],
                "run": _ec_query("DeleteReplicationGroup", names=("ReplicationGroupId",)),
            },
            {
                "id": "describe-subnet-groups",
                "label": "Describe subnet groups",
                "cli": "aws elasticache describe-cache-subnet-groups",
                "params": [
                    field("CacheSubnetGroupName", "Subnet group name"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeCacheSubnetGroups",
                    names=("CacheSubnetGroupName", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "create-subnet-group",
                "label": "Create subnet group",
                "cli": "aws elasticache create-cache-subnet-group --cache-subnet-group-name <name> --cache-subnet-group-description <text> --subnet-ids <ids>",
                "params": [
                    field("CacheSubnetGroupName", "Subnet group name", True),
                    field("CacheSubnetGroupDescription", "Description", True),
                    field("SubnetIds", "Subnet IDs (comma separated)", True),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateCacheSubnetGroup",
                    names=("CacheSubnetGroupName", "CacheSubnetGroupDescription", "SubnetIds", "Tags"),
                    transform=_ec_transform(lists=("SubnetIds",), tags=True),
                ),
            },
            {
                "id": "modify-subnet-group",
                "label": "Modify subnet group",
                "cli": "aws elasticache modify-cache-subnet-group --cache-subnet-group-name <name>",
                "params": [
                    field("CacheSubnetGroupName", "Subnet group name", True),
                    field("CacheSubnetGroupDescription", "Description"),
                    field("SubnetIds", "Subnet IDs (comma separated)"),
                ],
                "run": _ec_query(
                    "ModifyCacheSubnetGroup",
                    names=("CacheSubnetGroupName", "CacheSubnetGroupDescription", "SubnetIds"),
                    transform=_ec_transform(lists=("SubnetIds",)),
                ),
            },
            {
                "id": "delete-subnet-group",
                "label": "Delete subnet group",
                "cli": "aws elasticache delete-cache-subnet-group --cache-subnet-group-name <name>",
                "destructive": True,
                "params": [field("CacheSubnetGroupName", "Subnet group name", True)],
                "run": _ec_query("DeleteCacheSubnetGroup", names=("CacheSubnetGroupName",)),
            },
            {
                "id": "describe-parameter-groups",
                "label": "Describe parameter groups",
                "cli": "aws elasticache describe-cache-parameter-groups",
                "params": [
                    field("CacheParameterGroupName", "Parameter group name"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeCacheParameterGroups",
                    names=("CacheParameterGroupName", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "describe-parameters",
                "label": "Describe parameters",
                "cli": "aws elasticache describe-cache-parameters --cache-parameter-group-name <name>",
                "params": [
                    field("CacheParameterGroupName", "Parameter group name", True),
                    field("Source", "Source"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeCacheParameters",
                    names=("CacheParameterGroupName", "Source", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "create-parameter-group",
                "label": "Create parameter group",
                "cli": "aws elasticache create-cache-parameter-group --cache-parameter-group-name <name> --cache-parameter-group-family <family> --description <text>",
                "params": [
                    field("CacheParameterGroupName", "Parameter group name", True),
                    field("CacheParameterGroupFamily", "Parameter group family", True, placeholder="redis7"),
                    field("Description", "Description", True),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateCacheParameterGroup",
                    names=("CacheParameterGroupName", "CacheParameterGroupFamily", "Description", "Tags"),
                    transform=_ec_transform(tags=True),
                ),
            },
            {
                "id": "modify-parameter-group",
                "label": "Modify parameter group",
                "cli": "aws elasticache modify-cache-parameter-group --cache-parameter-group-name <name> --parameter-name-values ParameterNameValue=[...]",
                "params": [
                    field("CacheParameterGroupName", "Parameter group name", True),
                    field("ParameterNameValues", "Parameters (name=value pairs)", True, placeholder="maxmemory-policy=allkeys-lru"),
                ],
                "run": _ec_query(
                    "ModifyCacheParameterGroup",
                    names=("CacheParameterGroupName", "ParameterNameValues"),
                    transform=_ec_transform(parameters=True),
                ),
            },
            {
                "id": "reset-parameter-group",
                "label": "Reset parameter group",
                "cli": "aws elasticache reset-cache-parameter-group --cache-parameter-group-name <name> --reset-all-parameters",
                "params": [
                    field("CacheParameterGroupName", "Parameter group name", True),
                    field("ResetAllParameters", "Reset all parameters", False, kind="boolean", default="true"),
                    field("ParameterNameValues", "Parameters to reset (name=value pairs)"),
                ],
                "run": _ec_query(
                    "ResetCacheParameterGroup",
                    names=("CacheParameterGroupName", "ResetAllParameters", "ParameterNameValues"),
                    transform=_ec_transform(parameters=True),
                ),
            },
            {
                "id": "delete-parameter-group",
                "label": "Delete parameter group",
                "cli": "aws elasticache delete-cache-parameter-group --cache-parameter-group-name <name>",
                "destructive": True,
                "params": [field("CacheParameterGroupName", "Parameter group name", True)],
                "run": _ec_query("DeleteCacheParameterGroup", names=("CacheParameterGroupName",)),
            },
            {
                "id": "describe-engine-versions",
                "label": "Describe engine versions",
                "cli": "aws elasticache describe-cache-engine-versions --engine <engine>",
                "params": [
                    field("Engine", "Engine", False, default="redis"),
                    field("EngineVersion", "Engine version"),
                    field("CacheParameterGroupFamily", "Parameter group family"),
                    field("DefaultOnly", "Default only", False, kind="boolean"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeCacheEngineVersions",
                    names=(
                        "Engine", "EngineVersion", "CacheParameterGroupFamily",
                        "DefaultOnly", "MaxRecords", "Marker",
                    ),
                ),
            },
            {
                "id": "describe-users",
                "label": "Describe users",
                "cli": "aws elasticache describe-users",
                "params": [
                    field("UserId", "User ID"),
                    field("Engine", "Engine"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeUsers",
                    names=("UserId", "Engine", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "create-user",
                "label": "Create user",
                "cli": "aws elasticache create-user --user-id <id> --user-name <name> --engine <engine> --access-string <rules>",
                "params": [
                    field("UserId", "User ID", True),
                    field("UserName", "User name"),
                    field("Engine", "Engine", False, default="redis"),
                    field("AccessString", "Access string", False, default="on ~* +@all"),
                    field("AuthenticationMode", "Authentication mode", False, placeholder="password, iam or no-password-required"),
                    field("Passwords", "Passwords (comma separated)", False),
                    field("NoPasswordRequired", "No password required", False, kind="boolean"),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateUser",
                    names=(
                        "UserId", "UserName", "Engine", "AccessString",
                        "AuthenticationMode", "Passwords", "NoPasswordRequired", "Tags",
                    ),
                    transform=_ec_transform(tags=True, auth=True),
                ),
            },
            {
                "id": "modify-user",
                "label": "Modify user",
                "cli": "aws elasticache modify-user --user-id <id>",
                "params": [
                    field("UserId", "User ID", True),
                    field("Engine", "Engine"),
                    field("AccessString", "Access string"),
                    field("AppendAccessString", "Append to access string"),
                    field("AuthenticationMode", "Authentication mode", False, placeholder="password, iam or no-password-required"),
                    field("Passwords", "Passwords (comma separated)", False),
                    field("NoPasswordRequired", "No password required", False, kind="boolean"),
                ],
                "run": _ec_query(
                    "ModifyUser",
                    names=(
                        "UserId", "Engine", "AccessString", "AppendAccessString",
                        "AuthenticationMode", "Passwords", "NoPasswordRequired",
                    ),
                    transform=_ec_transform(auth=True),
                ),
            },
            {
                "id": "delete-user",
                "label": "Delete user",
                "cli": "aws elasticache delete-user --user-id <id>",
                "destructive": True,
                "params": [field("UserId", "User ID", True)],
                "run": _ec_query("DeleteUser", names=("UserId",)),
            },
            {
                "id": "describe-user-groups",
                "label": "Describe user groups",
                "cli": "aws elasticache describe-user-groups",
                "params": [
                    field("UserGroupId", "User group ID"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeUserGroups",
                    names=("UserGroupId", "MaxRecords", "Marker"),
                ),
            },
            {
                "id": "create-user-group",
                "label": "Create user group",
                "cli": "aws elasticache create-user-group --user-group-id <id> --engine <engine> --user-ids <ids>",
                "params": [
                    field("UserGroupId", "User group ID", True),
                    field("Engine", "Engine", False, default="redis"),
                    field("UserIds", "User IDs (comma separated)", False, placeholder="default"),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateUserGroup",
                    names=("UserGroupId", "Engine", "UserIds", "Tags"),
                    transform=_ec_transform(lists=("UserIds",), tags=True),
                ),
            },
            {
                "id": "modify-user-group",
                "label": "Modify user group",
                "cli": "aws elasticache modify-user-group --user-group-id <id>",
                "params": [
                    field("UserGroupId", "User group ID", True),
                    field("Engine", "Engine"),
                    field("UserIdsToAdd", "User IDs to add (comma separated)"),
                    field("UserIdsToRemove", "User IDs to remove (comma separated)"),
                ],
                "run": _ec_query(
                    "ModifyUserGroup",
                    names=("UserGroupId", "Engine", "UserIdsToAdd", "UserIdsToRemove"),
                    transform=_ec_transform(lists=("UserIdsToAdd", "UserIdsToRemove")),
                ),
            },
            {
                "id": "delete-user-group",
                "label": "Delete user group",
                "cli": "aws elasticache delete-user-group --user-group-id <id>",
                "destructive": True,
                "params": [field("UserGroupId", "User group ID", True)],
                "run": _ec_query("DeleteUserGroup", names=("UserGroupId",)),
            },
            {
                "id": "list-tags",
                "label": "List tags",
                "cli": "aws elasticache list-tags-for-resource --resource-name <arn>",
                "params": [field("ResourceName", "Resource ARN", True)],
                "run": _ec_query("ListTagsForResource", names=("ResourceName",)),
            },
            {
                "id": "add-tags",
                "label": "Add tags",
                "cli": "aws elasticache add-tags-to-resource --resource-name <arn> --tags Key=…,Value=…",
                "params": [
                    field("ResourceName", "Resource ARN", True),
                    field("Tags", "Tags", True, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "AddTagsToResource",
                    names=("ResourceName", "Tags"),
                    transform=_ec_transform(tags=True),
                ),
            },
            {
                "id": "remove-tags",
                "label": "Remove tags",
                "cli": "aws elasticache remove-tags-from-resource --resource-name <arn> --tag-keys <keys>",
                "destructive": True,
                "params": [
                    field("ResourceName", "Resource ARN", True),
                    field("TagKeys", "Tag keys (comma separated)", True),
                ],
                "run": _ec_query(
                    "RemoveTagsFromResource",
                    names=("ResourceName", "TagKeys"),
                    transform=_ec_transform(tag_keys=True),
                ),
            },
            {
                "id": "describe-snapshots",
                "label": "Describe snapshots",
                "cli": "aws elasticache describe-snapshots",
                "params": [
                    field("SnapshotName", "Snapshot name"),
                    field("CacheClusterId", "Cache cluster ID"),
                    field("ReplicationGroupId", "Replication group ID"),
                    field("SnapshotSource", "Snapshot source"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                    field("ShowNodeGroupConfig", "Show node group config", False, kind="boolean"),
                ],
                "run": _ec_query(
                    "DescribeSnapshots",
                    names=(
                        "SnapshotName", "CacheClusterId", "ReplicationGroupId",
                        "SnapshotSource", "MaxRecords", "Marker", "ShowNodeGroupConfig",
                    ),
                ),
            },
            {
                "id": "create-snapshot",
                "label": "Create snapshot",
                "cli": "aws elasticache create-snapshot --snapshot-name <name> --cache-cluster-id <id>",
                "params": [
                    field("SnapshotName", "Snapshot name", True),
                    field("CacheClusterId", "Cache cluster ID"),
                    field("ReplicationGroupId", "Replication group ID"),
                    field("KmsKeyId", "KMS key ID"),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateSnapshot",
                    names=("SnapshotName", "CacheClusterId", "ReplicationGroupId", "KmsKeyId", "Tags"),
                    transform=_ec_transform(tags=True),
                ),
            },
            {
                "id": "delete-snapshot",
                "label": "Delete snapshot",
                "cli": "aws elasticache delete-snapshot --snapshot-name <name>",
                "destructive": True,
                "params": [field("SnapshotName", "Snapshot name", True)],
                "run": _ec_query("DeleteSnapshot", names=("SnapshotName",)),
            },
            {
                "id": "describe-serverless-caches",
                "label": "Describe serverless caches",
                "cli": "aws elasticache describe-serverless-caches",
                "params": [
                    field("ServerlessCacheName", "Serverless cache name"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _ec_query(
                    "DescribeServerlessCaches",
                    names=("ServerlessCacheName", "MaxResults", "NextToken"),
                ),
            },
            {
                "id": "create-serverless-cache",
                "label": "Create serverless cache",
                "cli": "aws elasticache create-serverless-cache --serverless-cache-name <name> --engine <engine>",
                "params": [
                    field("ServerlessCacheName", "Serverless cache name", True),
                    field("Description", "Description"),
                    field("Engine", "Engine", True, placeholder="valkey or redis"),
                    field("MajorEngineVersion", "Major engine version"),
                    field("UserGroupId", "User group ID"),
                    field("SubnetIds", "Subnet IDs (comma separated)"),
                    field("SecurityGroupIds", "Security group IDs (comma separated)"),
                    field("SnapshotRetentionLimit", "Snapshot retention limit", False, kind="number"),
                    field("DailySnapshotTime", "Daily snapshot time"),
                    field("KmsKeyId", "KMS key ID"),
                    field("NetworkType", "Network type", False, default="ipv4"),
                    field("ConnectionType", "Connection type", False, default="vpc"),
                    field("DataStorageMaximum", "Data storage maximum", False, kind="number"),
                    field("DataStorageMinimum", "Data storage minimum", False, kind="number"),
                    field("DataStorageUnit", "Data storage unit", False, placeholder="GB"),
                    field("ECPUPerSecondMaximum", "ECPU per second maximum", False, kind="number"),
                    field("ECPUPerSecondMinimum", "ECPU per second minimum", False, kind="number"),
                    field("Tags", "Tags", False, placeholder="team=ops, env=dev"),
                ],
                "run": _ec_query(
                    "CreateServerlessCache",
                    names=(
                        "ServerlessCacheName", "Description", "Engine",
                        "MajorEngineVersion", "UserGroupId", "SubnetIds",
                        "SecurityGroupIds", "SnapshotRetentionLimit",
                        "DailySnapshotTime", "KmsKeyId", "NetworkType",
                        "ConnectionType", "DataStorageMaximum",
                        "DataStorageMinimum", "DataStorageUnit",
                        "ECPUPerSecondMaximum", "ECPUPerSecondMinimum", "Tags",
                    ),
                    transform=_ec_transform(
                        lists=("SubnetIds", "SecurityGroupIds"),
                        tags=True,
                        usage=True,
                    ),
                ),
            },
            {
                "id": "modify-serverless-cache",
                "label": "Modify serverless cache",
                "cli": "aws elasticache modify-serverless-cache --serverless-cache-name <name>",
                "params": [
                    field("ServerlessCacheName", "Serverless cache name", True),
                    field("Description", "Description"),
                    field("UserGroupId", "User group ID"),
                    field("RemoveUserGroup", "Remove user group", False, kind="boolean"),
                    field("SecurityGroupIds", "Security group IDs (comma separated)"),
                    field("SnapshotRetentionLimit", "Snapshot retention limit", False, kind="number"),
                    field("DailySnapshotTime", "Daily snapshot time"),
                    field("Engine", "Engine"),
                    field("MajorEngineVersion", "Major engine version"),
                    field("DataStorageMaximum", "Data storage maximum", False, kind="number"),
                    field("DataStorageMinimum", "Data storage minimum", False, kind="number"),
                    field("DataStorageUnit", "Data storage unit", False, placeholder="GB"),
                    field("ECPUPerSecondMaximum", "ECPU per second maximum", False, kind="number"),
                    field("ECPUPerSecondMinimum", "ECPU per second minimum", False, kind="number"),
                ],
                "run": _ec_query(
                    "ModifyServerlessCache",
                    names=(
                        "ServerlessCacheName", "Description", "UserGroupId",
                        "RemoveUserGroup", "SecurityGroupIds",
                        "SnapshotRetentionLimit", "DailySnapshotTime",
                        "Engine", "MajorEngineVersion",
                        "DataStorageMaximum", "DataStorageMinimum",
                        "DataStorageUnit", "ECPUPerSecondMaximum",
                        "ECPUPerSecondMinimum",
                    ),
                    transform=_ec_transform(lists=("SecurityGroupIds",), usage=True),
                ),
            },
            {
                "id": "delete-serverless-cache",
                "label": "Delete serverless cache",
                "cli": "aws elasticache delete-serverless-cache --serverless-cache-name <name>",
                "destructive": True,
                "params": [field("ServerlessCacheName", "Serverless cache name", True)],
                "run": _ec_query("DeleteServerlessCache", names=("ServerlessCacheName",)),
            },
            {
                "id": "describe-events",
                "label": "Describe events",
                "cli": "aws elasticache describe-events",
                "params": [
                    field("SourceIdentifier", "Source identifier"),
                    field("SourceType", "Source type"),
                    field("MaxRecords", "Max records", False, kind="number"),
                    field("Marker", "Marker"),
                ],
                "run": _ec_query(
                    "DescribeEvents",
                    names=("SourceIdentifier", "SourceType", "MaxRecords", "Marker"),
                ),
            },
        ],
    },
    "apigateway": _apigateway_catalogue(),
    "cloudfront": {
        "description": "Distributions, invalidations, policies, CloudFront Functions and origin access controls.",
        "operations": [
            {
                "id": "list-distributions",
                "label": "List distributions",
                "cli": "aws cloudfront list-distributions",
                "params": [],
                "run": _cf_send("GET", "/2020-05-31/distribution", ok=(200,)),
            },
            {
                "id": "get-distribution",
                "label": "Get distribution",
                "cli": "aws cloudfront get-distribution --id <id>",
                "params": [field("Id", "Distribution ID", True)],
                "run": _cf_send(
                    "GET", "/2020-05-31/distribution/{Id}", ("Id",), ok=(200,)
                ),
            },
            {
                "id": "get-distribution-config",
                "label": "Get distribution configuration",
                "cli": "aws cloudfront get-distribution-config --id <id>",
                "params": [field("Id", "Distribution ID", True)],
                "run": _cf_send(
                    "GET", "/2020-05-31/distribution/{Id}/config", ("Id",), ok=(200,)
                ),
            },
            {
                "id": "update-distribution",
                "label": "Update distribution",
                "cli": "aws cloudfront update-distribution --id <id> --if-match <etag> --distribution-config file://config.json",
                "params": [
                    field("Id", "Distribution ID", True),
                    field("Enabled", "Enabled", False, kind="boolean"),
                    field("Comment", "Comment"),
                ],
                "run": _cf_update_distribution,
            },
            {
                "id": "delete-distribution",
                "label": "Delete distribution",
                "cli": "aws cloudfront delete-distribution --id <id> --if-match <etag>",
                "destructive": True,
                "params": [field("Id", "Distribution ID", True)],
                "run": _cf_conditional_delete("/2020-05-31/distribution/{Id}", ("Id",)),
            },
            {
                "id": "list-invalidations",
                "label": "List invalidations",
                "cli": "aws cloudfront list-invalidations --distribution-id <id>",
                "params": [field("DistributionId", "Distribution ID", True)],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/distribution/{DistributionId}/invalidation",
                    ("DistributionId",),
                    ok=(200,),
                ),
            },
            {
                "id": "create-invalidation",
                "label": "Create invalidation",
                "cli": "aws cloudfront create-invalidation --distribution-id <id> --paths <paths>",
                "params": [
                    field("DistributionId", "Distribution ID", True),
                    field("Paths", "Object paths", True, kind="textarea", placeholder="/index.html\n/images/*"),
                    field("CallerReference", "Caller reference"),
                ],
                "run": _cf_send(
                    "POST",
                    "/2020-05-31/distribution/{DistributionId}/invalidation",
                    ("DistributionId",),
                    build=_cf_invalidation_body,
                    ok=(201,),
                ),
            },
            {
                "id": "get-invalidation",
                "label": "Get invalidation",
                "cli": "aws cloudfront get-invalidation --distribution-id <id> --id <invalidation-id>",
                "params": [
                    field("DistributionId", "Distribution ID", True),
                    field("Id", "Invalidation ID", True),
                ],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/distribution/{DistributionId}/invalidation/{Id}",
                    ("DistributionId", "Id"),
                    ok=(200,),
                ),
            },
            {
                "id": "list-origin-access-controls",
                "label": "List origin access controls",
                "cli": "aws cloudfront list-origin-access-controls",
                "params": [],
                "run": _cf_send("GET", "/2020-05-31/origin-access-control", ok=(200,)),
            },
            {
                "id": "get-origin-access-control",
                "label": "Get origin access control",
                "cli": "aws cloudfront get-origin-access-control --id <id>",
                "params": [field("Id", "Origin access control ID", True)],
                "run": _cf_send(
                    "GET", "/2020-05-31/origin-access-control/{Id}", ("Id",), ok=(200,)
                ),
            },
            {
                "id": "get-origin-access-control-config",
                "label": "Get origin access control configuration",
                "cli": "aws cloudfront get-origin-access-control-config --id <id>",
                "params": [field("Id", "Origin access control ID", True)],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/origin-access-control/{Id}/config",
                    ("Id",),
                    ok=(200,),
                ),
            },
            {
                "id": "create-origin-access-control",
                "label": "Create origin access control",
                "cli": "aws cloudfront create-origin-access-control --origin-access-control-config file://config.json",
                "params": [
                    field("Name", "Name", True),
                    field("Description", "Description"),
                    field("OriginType", "Origin type", False, default="s3"),
                    field("SigningBehavior", "Signing behavior", False, default="always"),
                    field("SigningProtocol", "Signing protocol", False, default="sigv4"),
                ],
                "run": _cf_send(
                    "POST",
                    "/2020-05-31/origin-access-control",
                    build=_cf_oac_create_body,
                    ok=(201,),
                ),
            },
            {
                "id": "update-origin-access-control",
                "label": "Update origin access control",
                "cli": "aws cloudfront update-origin-access-control --id <id> --if-match <etag> --origin-access-control-config file://config.json",
                "params": [
                    field("Id", "Origin access control ID", True),
                    field("Name", "Name"),
                    field("Description", "Description"),
                    field("OriginType", "Origin type"),
                    field("SigningBehavior", "Signing behavior"),
                    field("SigningProtocol", "Signing protocol"),
                ],
                "run": _cf_update_oac,
            },
            {
                "id": "delete-origin-access-control",
                "label": "Delete origin access control",
                "cli": "aws cloudfront delete-origin-access-control --id <id> --if-match <etag>",
                "destructive": True,
                "params": [field("Id", "Origin access control ID", True)],
                "run": _cf_conditional_delete(
                    "/2020-05-31/origin-access-control/{Id}", ("Id",)
                ),
            },
            {
                "id": "list-origin-request-policies",
                "label": "List origin request policies",
                "cli": "aws cloudfront list-origin-request-policies",
                "params": [field("Type", "Type")],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/origin-request-policy",
                    query=("Type",),
                    ok=(200,),
                ),
            },
            {
                "id": "get-origin-request-policy",
                "label": "Get origin request policy",
                "cli": "aws cloudfront get-origin-request-policy --id <id>",
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/origin-request-policy/{Id}",
                    ("Id",),
                    ok=(200,),
                ),
            },
            {
                "id": "get-origin-request-policy-config",
                "label": "Get origin request policy configuration",
                "cli": "aws cloudfront get-origin-request-policy-config --id <id>",
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/origin-request-policy/{Id}/config",
                    ("Id",),
                    ok=(200,),
                ),
            },
            {
                "id": "create-origin-request-policy",
                "label": "Create origin request policy",
                "cli": "aws cloudfront create-origin-request-policy --origin-request-policy-config file://config.json",
                "params": [
                    field("Name", "Name", True),
                    field("Comment", "Comment"),
                    field("HeaderBehavior", "Header behavior", False, default="none"),
                    field("Headers", "Headers", False, placeholder="Host, Origin"),
                    field("CookieBehavior", "Cookie behavior", False, default="none"),
                    field("Cookies", "Cookies"),
                    field("QueryStringBehavior", "Query string behavior", False, default="none"),
                    field("QueryStrings", "Query strings"),
                ],
                "run": _cf_create_policy(
                    "OriginRequestPolicyConfig",
                    "/2020-05-31/origin-request-policy",
                    _cf_apply_origin_request_policy,
                ),
            },
            {
                "id": "update-origin-request-policy",
                "label": "Update origin request policy",
                "cli": "aws cloudfront update-origin-request-policy --id <id> --if-match <etag> --origin-request-policy-config file://config.json",
                "params": [
                    field("Id", "Policy ID", True),
                    field("Name", "Name"),
                    field("Comment", "Comment"),
                    field("HeaderBehavior", "Header behavior"),
                    field("Headers", "Headers"),
                    field("CookieBehavior", "Cookie behavior"),
                    field("Cookies", "Cookies"),
                    field("QueryStringBehavior", "Query string behavior"),
                    field("QueryStrings", "Query strings"),
                ],
                "run": _cf_update_policy(
                    "/2020-05-31/origin-request-policy/{Id}",
                    _cf_apply_origin_request_policy,
                ),
            },
            {
                "id": "delete-origin-request-policy",
                "label": "Delete origin request policy",
                "cli": "aws cloudfront delete-origin-request-policy --id <id> --if-match <etag>",
                "destructive": True,
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_conditional_delete(
                    "/2020-05-31/origin-request-policy/{Id}", ("Id",)
                ),
            },
            {
                "id": "list-response-headers-policies",
                "label": "List response headers policies",
                "cli": "aws cloudfront list-response-headers-policies",
                "params": [field("Type", "Type")],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/response-headers-policy",
                    query=("Type",),
                    ok=(200,),
                ),
            },
            {
                "id": "get-response-headers-policy",
                "label": "Get response headers policy",
                "cli": "aws cloudfront get-response-headers-policy --id <id>",
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/response-headers-policy/{Id}",
                    ("Id",),
                    ok=(200,),
                ),
            },
            {
                "id": "get-response-headers-policy-config",
                "label": "Get response headers policy configuration",
                "cli": "aws cloudfront get-response-headers-policy-config --id <id>",
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/response-headers-policy/{Id}/config",
                    ("Id",),
                    ok=(200,),
                ),
            },
            {
                "id": "create-response-headers-policy",
                "label": "Create response headers policy",
                "cli": "aws cloudfront create-response-headers-policy --response-headers-policy-config file://config.json",
                "params": [
                    field("Name", "Name", True),
                    field("Comment", "Comment"),
                ],
                "run": _cf_create_policy(
                    "ResponseHeadersPolicyConfig",
                    "/2020-05-31/response-headers-policy",
                    _cf_apply_response_headers_policy,
                ),
            },
            {
                "id": "update-response-headers-policy",
                "label": "Update response headers policy",
                "cli": "aws cloudfront update-response-headers-policy --id <id> --if-match <etag> --response-headers-policy-config file://config.json",
                "params": [
                    field("Id", "Policy ID", True),
                    field("Name", "Name"),
                    field("Comment", "Comment"),
                ],
                "run": _cf_update_policy(
                    "/2020-05-31/response-headers-policy/{Id}",
                    _cf_apply_response_headers_policy,
                ),
            },
            {
                "id": "delete-response-headers-policy",
                "label": "Delete response headers policy",
                "cli": "aws cloudfront delete-response-headers-policy --id <id> --if-match <etag>",
                "destructive": True,
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_conditional_delete(
                    "/2020-05-31/response-headers-policy/{Id}", ("Id",)
                ),
            },
            {
                "id": "list-cache-policies",
                "label": "List cache policies",
                "cli": "aws cloudfront list-cache-policies",
                "params": [field("Type", "Type")],
                "run": _cf_send(
                    "GET", "/2020-05-31/cache-policy", query=("Type",), ok=(200,)
                ),
            },
            {
                "id": "get-cache-policy",
                "label": "Get cache policy",
                "cli": "aws cloudfront get-cache-policy --id <id>",
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_send(
                    "GET", "/2020-05-31/cache-policy/{Id}", ("Id",), ok=(200,)
                ),
            },
            {
                "id": "get-cache-policy-config",
                "label": "Get cache policy configuration",
                "cli": "aws cloudfront get-cache-policy-config --id <id>",
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_send(
                    "GET", "/2020-05-31/cache-policy/{Id}/config", ("Id",), ok=(200,)
                ),
            },
            {
                "id": "create-cache-policy",
                "label": "Create cache policy",
                "cli": "aws cloudfront create-cache-policy --cache-policy-config file://config.json",
                "params": [
                    field("Name", "Name", True),
                    field("Comment", "Comment"),
                    field("MinTTL", "Minimum TTL", False, default="0"),
                    field("DefaultTTL", "Default TTL"),
                    field("MaxTTL", "Maximum TTL"),
                    field("HeaderBehavior", "Header behavior", False, default="none"),
                    field("Headers", "Headers", False, placeholder="Host, Origin"),
                    field("CookieBehavior", "Cookie behavior", False, default="none"),
                    field("Cookies", "Cookies"),
                    field("QueryStringBehavior", "Query string behavior", False, default="none"),
                    field("QueryStrings", "Query strings"),
                    field("EnableAcceptEncodingGzip", "Compress gzip", False, kind="boolean"),
                    field("EnableAcceptEncodingBrotli", "Compress Brotli", False, kind="boolean"),
                ],
                "run": _cf_create_policy(
                    "CachePolicyConfig",
                    "/2020-05-31/cache-policy",
                    _cf_apply_cache_policy,
                ),
            },
            {
                "id": "update-cache-policy",
                "label": "Update cache policy",
                "cli": "aws cloudfront update-cache-policy --id <id> --if-match <etag> --cache-policy-config file://config.json",
                "params": [
                    field("Id", "Policy ID", True),
                    field("Name", "Name"),
                    field("Comment", "Comment"),
                    field("MinTTL", "Minimum TTL"),
                    field("DefaultTTL", "Default TTL"),
                    field("MaxTTL", "Maximum TTL"),
                    field("HeaderBehavior", "Header behavior"),
                    field("Headers", "Headers"),
                    field("CookieBehavior", "Cookie behavior"),
                    field("Cookies", "Cookies"),
                    field("QueryStringBehavior", "Query string behavior"),
                    field("QueryStrings", "Query strings"),
                    field("EnableAcceptEncodingGzip", "Compress gzip", False, kind="boolean"),
                    field("EnableAcceptEncodingBrotli", "Compress Brotli", False, kind="boolean"),
                ],
                "run": _cf_update_policy(
                    "/2020-05-31/cache-policy/{Id}", _cf_apply_cache_policy
                ),
            },
            {
                "id": "delete-cache-policy",
                "label": "Delete cache policy",
                "cli": "aws cloudfront delete-cache-policy --id <id> --if-match <etag>",
                "destructive": True,
                "params": [field("Id", "Policy ID", True)],
                "run": _cf_conditional_delete(
                    "/2020-05-31/cache-policy/{Id}", ("Id",)
                ),
            },
            {
                "id": "list-functions",
                "label": "List functions",
                "cli": "aws cloudfront list-functions",
                "params": [field("Stage", "Stage")],
                "run": _cf_send(
                    "GET", "/2020-05-31/function", query=("Stage",), ok=(200,)
                ),
            },
            {
                "id": "describe-function",
                "label": "Describe function",
                "cli": "aws cloudfront describe-function --name <name>",
                "params": [
                    field("Name", "Function name", True),
                    field("Stage", "Stage"),
                ],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/function/{Name}/describe",
                    ("Name",),
                    query=("Stage",),
                    ok=(200,),
                ),
            },
            {
                "id": "get-function",
                "label": "Get function code",
                "cli": "aws cloudfront get-function --name <name> --stage <stage>",
                "params": [
                    field("Name", "Function name", True),
                    field("Stage", "Stage"),
                ],
                "run": _cf_send(
                    "GET",
                    "/2020-05-31/function/{Name}",
                    ("Name",),
                    query=("Stage",),
                    ok=(200,),
                ),
            },
            {
                "id": "publish-function",
                "label": "Publish function",
                "cli": "aws cloudfront publish-function --name <name> --if-match <etag>",
                "params": [field("Name", "Function name", True)],
                "run": _cf_publish_function,
            },
            {
                "id": "list-tags",
                "label": "List tags",
                "cli": "aws cloudfront list-tags-for-resource --resource <arn>",
                "params": [field("Resource", "Resource ARN", True)],
                "run": _cf_send(
                    "GET", "/2020-05-31/tagging", query=("Resource",), ok=(200,)
                ),
            },
            {
                "id": "tag-resource",
                "label": "Tag resource",
                "cli": "aws cloudfront tag-resource --resource <arn> --tags Key=…,Value=…",
                "params": [
                    field("Resource", "Resource ARN", True),
                    field("Tags", "Tags", True, placeholder="key=value, key2=value2"),
                ],
                "run": _cf_send(
                    "POST",
                    "/2020-05-31/tagging",
                    query=("Resource",),
                    fixed_query=(("Operation", "Tag"),),
                    build=_cf_tags_body,
                    ok=(200, 204),
                ),
            },
            {
                "id": "untag-resource",
                "label": "Untag resource",
                "cli": "aws cloudfront untag-resource --resource <arn> --tag-keys key1,key2",
                "destructive": True,
                "params": [
                    field("Resource", "Resource ARN", True),
                    field("Keys", "Tag keys", True, placeholder="key1, key2"),
                ],
                "run": _cf_send(
                    "POST",
                    "/2020-05-31/tagging",
                    query=("Resource",),
                    fixed_query=(("Operation", "Untag"),),
                    build=_cf_untag_body,
                    ok=(200, 204),
                ),
            },
        ],
    },
    "cloudformation": {
        "description": "Stacks, change sets, drift, exports and stack sets: deploy a template and read back what the deploy made.",
        "operations": [
            {
                "id": "list-stacks",
                "label": "List stacks",
                "cli": "aws cloudformation list-stacks --stack-status-filter <status>",
                "params": [
                    field("StackStatusFilter", "Stack status filter", False, placeholder="CREATE_COMPLETE, UPDATE_COMPLETE"),
                    field("NextToken", "Next token"),
                ],
                "run": _cfn("ListStacks", build=_cfn_list_stacks),
            },
            {
                "id": "describe-stacks",
                "label": "Describe stacks",
                "cli": "aws cloudformation describe-stacks --stack-name <name>",
                "params": [field("StackName", "Stack name")],
                "run": _cfn("DescribeStacks", names=("StackName",)),
            },
            {
                "id": "create-stack",
                "label": "Create stack",
                "cli": "aws cloudformation create-stack --stack-name <name> --template-body file://template.yaml",
                "params": [
                    field("StackName", "Stack name", True),
                    field("TemplateBody", "Template body", False, kind="textarea", placeholder="{…} or YAML"),
                    field("TemplateURL", "Template URL"),
                    field("Parameters", "Parameters (key=value per line)", False, kind="textarea", placeholder="TopicName=my-topic"),
                    field("Tags", "Tags (key=value per line)", False, kind="textarea", placeholder="owner=platform"),
                    field("Capabilities", "Capabilities", False, placeholder="CAPABILITY_IAM, CAPABILITY_NAMED_IAM, CAPABILITY_AUTO_EXPAND"),
                    field("OnFailure", "On failure", False, placeholder="ROLLBACK, DELETE, DO_NOTHING"),
                    field("DisableRollback", "Disable rollback", False, kind="checkbox"),
                    field("EnableTerminationProtection", "Termination protection", False, kind="checkbox"),
                ],
                "run": _cfn("CreateStack", build=_cfn_create_stack),
            },
            {
                "id": "update-stack",
                "label": "Update stack",
                "cli": "aws cloudformation update-stack --stack-name <name> --template-body file://template.yaml",
                "params": [
                    field("StackName", "Stack name", True),
                    field("TemplateBody", "Template body", False, kind="textarea"),
                    field("TemplateURL", "Template URL"),
                    field("UsePreviousTemplate", "Use previous template", False, kind="checkbox"),
                    field("Parameters", "Parameters (key=value per line)", False, kind="textarea"),
                    field("Tags", "Tags (key=value per line)", False, kind="textarea"),
                    field("Capabilities", "Capabilities", False, placeholder="CAPABILITY_IAM, CAPABILITY_NAMED_IAM, CAPABILITY_AUTO_EXPAND"),
                    field("DisableRollback", "Disable rollback", False, kind="checkbox"),
                ],
                "run": _cfn("UpdateStack", build=_cfn_update_stack),
            },
            {
                "id": "delete-stack",
                "label": "Delete stack",
                "cli": "aws cloudformation delete-stack --stack-name <name>",
                "destructive": True,
                "params": [
                    field("StackName", "Stack name", True),
                    field("RetainResources", "Retain resources", False, placeholder="LogicalId1, LogicalId2"),
                    field("RoleARN", "Role ARN"),
                ],
                "run": _cfn("DeleteStack", build=_cfn_delete_stack),
            },
            {
                "id": "describe-stack-events",
                "label": "Describe stack events",
                "cli": "aws cloudformation describe-stack-events --stack-name <name>",
                "params": [field("StackName", "Stack name", True), field("NextToken", "Next token")],
                "run": _cfn("DescribeStackEvents", names=("StackName", "NextToken")),
            },
            {
                "id": "describe-stack-resource",
                "label": "Describe stack resource",
                "cli": "aws cloudformation describe-stack-resource --stack-name <name> --logical-resource-id <id>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("LogicalResourceId", "Logical resource ID", True),
                ],
                "run": _cfn("DescribeStackResource", names=("StackName", "LogicalResourceId")),
            },
            {
                "id": "describe-stack-resources",
                "label": "Describe stack resources",
                "cli": "aws cloudformation describe-stack-resources --stack-name <name>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("LogicalResourceId", "Logical resource ID"),
                ],
                "run": _cfn("DescribeStackResources", names=("StackName", "LogicalResourceId")),
            },
            {
                "id": "get-template",
                "label": "Get template",
                "cli": "aws cloudformation get-template --stack-name <name>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("TemplateStage", "Template stage", False, placeholder="Original or Processed"),
                ],
                "run": _cfn("GetTemplate", names=("StackName", "TemplateStage")),
            },
            {
                "id": "validate-template",
                "label": "Validate template",
                "cli": "aws cloudformation validate-template --template-body file://template.yaml",
                "params": [
                    field("TemplateBody", "Template body", False, kind="textarea"),
                    field("TemplateURL", "Template URL"),
                ],
                "run": _cfn("ValidateTemplate", names=("TemplateBody", "TemplateURL")),
            },
            {
                "id": "get-template-summary",
                "label": "Get template summary",
                "cli": "aws cloudformation get-template-summary --template-body file://template.yaml",
                "params": [
                    field("TemplateBody", "Template body", False, kind="textarea"),
                    field("TemplateURL", "Template URL"),
                    field("StackName", "Stack name"),
                ],
                "run": _cfn("GetTemplateSummary", names=("TemplateBody", "TemplateURL", "StackName")),
            },
            {
                "id": "rollback-stack",
                "label": "Rollback stack",
                "cli": "aws cloudformation rollback-stack --stack-name <name>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("RoleARN", "Role ARN"),
                    field("RetainExceptOnCreate", "Retain resources created by the rollback", False, kind="checkbox"),
                ],
                "run": _cfn("RollbackStack", names=("StackName", "RoleARN", "RetainExceptOnCreate")),
            },
            {
                "id": "list-change-sets",
                "label": "List change sets",
                "cli": "aws cloudformation list-change-sets --stack-name <name>",
                "params": [field("StackName", "Stack name", True), field("NextToken", "Next token")],
                "run": _cfn("ListChangeSets", names=("StackName", "NextToken")),
            },
            {
                "id": "describe-change-set",
                "label": "Describe change set",
                "cli": "aws cloudformation describe-change-set --change-set-name <name> --stack-name <stack>",
                "params": [
                    field("ChangeSetName", "Change set name", True),
                    field("StackName", "Stack name"),
                ],
                "run": _cfn("DescribeChangeSet", names=("ChangeSetName", "StackName")),
            },
            {
                "id": "create-change-set",
                "label": "Create change set",
                "cli": "aws cloudformation create-change-set --stack-name <name> --change-set-name <set> --template-body file://template.yaml",
                "params": [
                    field("StackName", "Stack name", True),
                    field("ChangeSetName", "Change set name", True),
                    field("ChangeSetType", "Change set type", False, placeholder="UPDATE, CREATE, IMPORT", default="UPDATE"),
                    field("TemplateBody", "Template body", False, kind="textarea"),
                    field("TemplateURL", "Template URL"),
                    field("UsePreviousTemplate", "Use previous template", False, kind="checkbox"),
                    field("Description", "Description"),
                    field("Parameters", "Parameters (key=value per line)", False, kind="textarea"),
                    field("Tags", "Tags (key=value per line)", False, kind="textarea"),
                    field("Capabilities", "Capabilities", False, placeholder="CAPABILITY_IAM, CAPABILITY_NAMED_IAM, CAPABILITY_AUTO_EXPAND"),
                    field("OnStackFailure", "On stack failure", False, placeholder="ROLLBACK, DELETE, DO_NOTHING"),
                ],
                "run": _cfn("CreateChangeSet", build=_cfn_create_change_set),
            },
            {
                "id": "execute-change-set",
                "label": "Execute change set",
                "cli": "aws cloudformation execute-change-set --change-set-name <name> --stack-name <stack>",
                "params": [
                    field("ChangeSetName", "Change set name", True),
                    field("StackName", "Stack name"),
                    field("DisableRollback", "Disable rollback", False, kind="checkbox"),
                ],
                "run": _cfn("ExecuteChangeSet", names=("ChangeSetName", "StackName", "DisableRollback")),
            },
            {
                "id": "delete-change-set",
                "label": "Delete change set",
                "cli": "aws cloudformation delete-change-set --change-set-name <name> --stack-name <stack>",
                "destructive": True,
                "params": [
                    field("ChangeSetName", "Change set name", True),
                    field("StackName", "Stack name"),
                ],
                "run": _cfn("DeleteChangeSet", names=("ChangeSetName", "StackName")),
            },
            {
                "id": "detect-stack-drift",
                "label": "Detect stack drift",
                "cli": "aws cloudformation detect-stack-drift --stack-name <name>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("LogicalResourceIds", "Logical resource IDs", False, placeholder="Topic, Queue"),
                ],
                "run": _cfn("DetectStackDrift", build=_cfn_detect_stack_drift),
            },
            {
                "id": "describe-stack-drift-detection-status",
                "label": "Describe drift detection status",
                "cli": "aws cloudformation describe-stack-drift-detection-status --stack-drift-detection-id <id>",
                "params": [field("StackDriftDetectionId", "Drift detection ID", True)],
                "run": _cfn("DescribeStackDriftDetectionStatus", names=("StackDriftDetectionId",)),
            },
            {
                "id": "detect-stack-resource-drift",
                "label": "Detect resource drift",
                "cli": "aws cloudformation detect-stack-resource-drift --stack-name <name> --logical-resource-id <id>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("LogicalResourceId", "Logical resource ID", True),
                ],
                "run": _cfn("DetectStackResourceDrift", names=("StackName", "LogicalResourceId")),
            },
            {
                "id": "describe-stack-resource-drifts",
                "label": "Describe stack resource drifts",
                "cli": "aws cloudformation describe-stack-resource-drifts --stack-name <name>",
                "params": [
                    field("StackName", "Stack name", True),
                    field("StackResourceDriftStatusFilters", "Drift status filter", False, placeholder="IN_SYNC, MODIFIED, DELETED, NOT_CHECKED"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _cfn("DescribeStackResourceDrifts", build=_cfn_describe_resource_drifts),
            },
            {
                "id": "list-exports",
                "label": "List exports",
                "cli": "aws cloudformation list-exports",
                "params": [field("NextToken", "Next token")],
                "run": _cfn("ListExports", names=("NextToken",)),
            },
            {
                "id": "describe-stack-set",
                "label": "Describe stack set",
                "cli": "aws cloudformation describe-stack-set --stack-set-name <name>",
                "params": [field("StackSetName", "Stack set name", True)],
                "run": _cfn("DescribeStackSet", names=("StackSetName",)),
            },
            {
                "id": "list-stack-instances",
                "label": "List stack instances",
                "cli": "aws cloudformation list-stack-instances --stack-set-name <name>",
                "params": [
                    field("StackSetName", "Stack set name", True),
                    field("StackInstanceAccount", "Stack instance account"),
                    field("StackInstanceRegion", "Stack instance region"),
                    field("MaxResults", "Max results", False, kind="number"),
                    field("NextToken", "Next token"),
                ],
                "run": _cfn("ListStackInstances", build=_cfn_stack_set_instances),
            },
        ],
    },
}


def public_catalogue() -> dict:
    """The catalogue minus the callables, for the UI."""
    return {
        service: {
            "description": spec["description"],
            "operations": [
                {key: value for key, value in op.items() if key != "run"}
                for op in spec["operations"]
            ],
        }
        for service, spec in CATALOGUE.items()
    }


def _error_message(body: str, status: int) -> str:
    """The human half of a failed call: S3's XML ``<Message>`` or the AWS JSON message."""
    text = body or ""
    match = re.search(r"<Message>(.*?)</Message>", text, re.S)
    if match:
        return html.unescape(match.group(1)).strip()
    try:
        payload = json.loads(text)
    except (TypeError, ValueError):
        payload = None
    if isinstance(payload, dict):
        for key in ("message", "Message", "error", "errorMessage"):
            value = payload.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
    return f"HTTP {status}" if status else "the emulator did not answer"


def run_action(service, operation, params, account, region, call, s3):
    spec = CATALOGUE.get(service)
    if spec is None:
        return {"ok": False, "error": f"no actions for service {service}"}
    op = next((item for item in spec["operations"] if item["id"] == operation), None)
    if op is None:
        return {"ok": False, "error": f"unknown action {operation} for {service}"}
    missing = [
        item["name"]
        for item in op.get("params", [])
        if item.get("required") and not str(params.get(item["name"], "")).strip()
    ]
    if missing:
        return {"ok": False, "error": "missing parameter: " + ", ".join(missing)}
    try:
        ok, status, body = op["run"](params, account, region, call, s3)
    except json.JSONDecodeError as exc:
        return {"ok": False, "error": f"invalid JSON parameter: {exc}"}
    except (KeyError, ValueError) as exc:
        return {"ok": False, "error": f"invalid parameter: {exc}"}
    return {
        "ok": ok,
        "status": status,
        "cli": op.get("cli", ""),
        "body": body,
        "error": "" if ok else _error_message(body, status),
    }
