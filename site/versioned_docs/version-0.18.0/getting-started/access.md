---
sidebar_position: 3
title: Accessing it
---

One host serves three namespaces, and the path says which: `/console` is the console, `/api`
is the control API, and everything else belongs to the emulator. The **console** answers
a browser; the **gateway** answers anything that signs a request.

| What | On the host | Inside the compose network | Behind a proxy |
| --- | --- | --- | --- |
| Console | `http://localhost:4570/console/` | `http://emuplane:4570/console/` | [`EP_CONSOLE_URL`](../reference/configuration.md) |
| Control API | `http://localhost:4570/api/…` | `http://emuplane:4570/api/…` | [`EP_GATEWAY_URL`](../reference/configuration.md)/api/… |
| AWS gateway (emulator) | `http://localhost:4570` | `http://emuplane:4570` | `EP_GATEWAY_URL` |

The compose file calls the service `emuplane` and serves both halves on `:4570`. The
split `web` and `gateway` services exist only in the [Helm charts](../deployment/kubernetes.md),
where the gateway keeps `:4571`.

The host side publishes **only on loopback** (`127.0.0.1`), so `localhost:4570` is
the address on the machine running compose. From another machine, use the proxy
address or publish the port yourself.

The backend — the emulator itself — is **never published**. The gateway reaches it
over the compose network at `EP_BACKEND_URL`, which is why no AWS client ever needs
the emulator's address: it needs the gateway's.

## The console

```text
http://localhost:4570/          → redirects to /console
http://localhost:4570/console/  → redirects to /console/login
http://localhost:4570/console/signup → the first account
```

A deployment with a proxy puts a name in front of the same port; that name is what
`EP_CONSOLE_URL` holds, and what the reset mail links to.

## The AWS CLI

An endpoint and a key, then the CLI is ordinary:

```bash
export AWS_ENDPOINT_URL=http://localhost:4570
export AWS_ACCESS_KEY_ID=<the key id from the console>
export AWS_SECRET_ACCESS_KEY=<the secret, shown once>
export AWS_DEFAULT_REGION=us-east-1

aws s3 ls
aws s3api list-buckets
```

Per command instead of environment:

```bash
aws --endpoint-url http://localhost:4570 --region us-east-1 s3 ls
```

The address is the gateway's, wherever it answers — `http://localhost:4570`,
`http://10.0.0.5:4570` once published, or the proxy's hostname. In the role split the
gateway is its own service and keeps `:4571`. The region has to be
one the account has **enabled**; `us-east-1` always is, and any other region is
enabled on first use or from the console.

## The two kinds of key

| Key | Secret | Verified |
| --- | --- | --- |
| `AKIA…` issued in the console (**the account menu → Security credentials**) | its own secret, shown once | yes — the gateway verifies the signature with `EP_GATEWAY_AUTH=on`; the emulator checks it with `off` |
| the 12-digit account id | anything | no — it is that account's root marker, accepted only with `EP_GATEWAY_AUTH=off` |

With `EP_GATEWAY_AUTH=on` (the compose default; the Helm chart hardcodes it, and a bare
process defaults to `off`), sign every request with an issued `AKIA…` key: the gateway
verifies the signature and refuses a bare 12-digit account id with `InvalidAccessKeyId`.
With `EP_GATEWAY_AUTH=off`, `AWS_ACCESS_KEY_ID=<account id>` with
`AWS_SECRET_ACCESS_KEY=x` is forwarded as the account's root marker — the trusted bare
install. For a client you actually care about, issue an `AKIA…` key and keep the 12-digit
form out of your scripts.

A request with **no** key at all is anonymous: an object read succeeds only where
the bucket's own policy allows it, and `ListBuckets` is refused with `403
AccessDenied` — see [Limits](../reference/limits.md#the-gateway).
