// The dashboard widget editor: widgets listed as rows and one widget edited as a form.
import { useMemo, useState } from 'react'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Textarea from '@cloudscape-design/components/textarea'
import {
  WIDGET_STATISTICS,
  WIDGET_TYPES,
  WIDGET_VIEWS,
  blankRow,
  blankWidget,
  parseDashboard,
  removeWidget,
  replaceWidget,
  serializeDashboard,
  widgetForm,
  widgetFromForm,
  widgetSummary,
} from '../dashboard'

const statistics = WIDGET_STATISTICS.map((value) => ({ label: value, value }))

export function WidgetEditor({ widget, onSave, onCancel }) {
  const [form, setForm] = useState(() => widgetForm(widget))
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((current) => ({ ...current, ...patch }))
  const setRow = (index, patch) =>
    set({ rows: form.rows.map((row, at) => (at === index ? { ...row, ...patch } : row)) })

  const submit = async () => {
    setBusy(true)
    try {
      await onSave(widgetFromForm(form))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Form
      actions={
        <SpaceBetween direction="horizontal" size="xs">
          <Button onClick={onCancel}>Back to widgets</Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            Save widget
          </Button>
        </SpaceBetween>
      }
    >
      <SpaceBetween size="m">
        <FormField label="Widget type">
          <Select
            selectedOption={WIDGET_TYPES.find((option) => option.value === form.type) || WIDGET_TYPES[0]}
            options={WIDGET_TYPES}
            onChange={({ detail }) => set({ type: detail.selectedOption.value })}
          />
        </FormField>
        <FormField label="Widget title">
          <Input value={form.title} onChange={({ detail }) => set({ title: detail.value })} />
        </FormField>
        {form.type === 'text' ? (
          <FormField label="Widget text">
            <Textarea rows={4} value={form.text} onChange={({ detail }) => set({ text: detail.value })} />
          </FormField>
        ) : (
          <>
            <FormField label="Widget view" description="How the console draws the widget.">
              <Select
                selectedOption={WIDGET_VIEWS.find((option) => option.value === form.view) || WIDGET_VIEWS[0]}
                options={WIDGET_VIEWS}
                onChange={({ detail }) => set({ view: detail.selectedOption.value })}
              />
            </FormField>
            {form.view === 'gauge' ? (
              <FormField label="Gauge maximum" description="The end of the gauge; leave blank to scale to the value.">
                <Input
                  type="number"
                  value={String(form.max)}
                  onChange={({ detail }) => set({ max: detail.value })}
                />
              </FormField>
            ) : null}
            <SpaceBetween size="m">
              <Header
                variant="h3"
                description="One GetMetricData query per metric. Dimensions are Name=Value pairs, comma separated."
                actions={<Button onClick={() => set({ rows: [...form.rows, blankRow()] })}>Add metric</Button>}
              >
                Metrics
              </Header>
              {form.rows.map((row, index) => (
                <SpaceBetween key={index} size="xs">
                  <Header
                    variant="h4"
                    actions={
                      form.rows.length > 1 ? (
                        <Button
                          variant="inline-link"
                          onClick={() => set({ rows: form.rows.filter((_, at) => at !== index) })}
                        >
                          Remove metric
                        </Button>
                      ) : null
                    }
                  >
                    Metric {index + 1}
                  </Header>
                  <ColumnLayout columns={3}>
                    <FormField label="Metric namespace">
                      <Input
                        value={row.namespace}
                        placeholder="AWS/Lambda"
                        onChange={({ detail }) => setRow(index, { namespace: detail.value })}
                      />
                    </FormField>
                    <FormField label="Metric name">
                      <Input
                        value={row.metricName}
                        placeholder="Invocations"
                        onChange={({ detail }) => setRow(index, { metricName: detail.value })}
                      />
                    </FormField>
                    <FormField label="Dimensions">
                      <Input
                        value={row.dimensions}
                        placeholder="FunctionName=my-function"
                        onChange={({ detail }) => setRow(index, { dimensions: detail.value })}
                      />
                    </FormField>
                    <FormField label="Statistic">
                      <Select
                        selectedOption={
                          statistics.find((option) => option.value === row.stat) || statistics[0]
                        }
                        options={statistics}
                        onChange={({ detail }) => setRow(index, { stat: detail.selectedOption.value })}
                      />
                    </FormField>
                    <FormField label="Period (seconds)">
                      <Input
                        type="number"
                        value={String(row.period)}
                        onChange={({ detail }) => setRow(index, { period: detail.value })}
                      />
                    </FormField>
                    <FormField label="Label">
                      <Input
                        value={row.label}
                        onChange={({ detail }) => setRow(index, { label: detail.value })}
                      />
                    </FormField>
                  </ColumnLayout>
                </SpaceBetween>
              ))}
            </SpaceBetween>
          </>
        )}
        <FormField label="Widget width" description="Grid columns out of 24; 24 spans the dashboard.">
          <Input
            type="number"
            value={String(form.width)}
            onChange={({ detail }) => set({ width: detail.value })}
          />
        </FormField>
      </SpaceBetween>
    </Form>
  )
}

export function DashboardEditor({ body, onChange }) {
  const [editing, setEditing] = useState(null)
  const widgets = useMemo(() => parseDashboard(body), [body])
  const rows = widgets.map((widget, index) => ({ ...widgetSummary(widget, index), id: String(index) }))

  if (editing) {
    return (
      <WidgetEditor
        widget={editing.widget}
        onCancel={() => setEditing(null)}
        onSave={(widget) => {
          onChange(
            serializeDashboard(
              editing.index === null
                ? [...widgets, widget]
                : replaceWidget(widgets, editing.index, widget),
            ),
          )
          setEditing(null)
        }}
      />
    )
  }

  return (
    <SpaceBetween size="m">
      <Table
        items={rows}
        trackBy={(item) => item.id}
        header={
          <Header
            variant="h3"
            counter={`(${rows.length})`}
            actions={<Button onClick={() => setEditing({ index: null, widget: blankWidget('metric') })}>Add widget</Button>}
          >
            Widgets
          </Header>
        }
        columnDefinitions={[
          { id: 'title', header: 'Widget', cell: (item) => item.title },
          { id: 'type', header: 'Type', cell: (item) => item.type, width: 110 },
          { id: 'view', header: 'View', cell: (item) => item.view, width: 140 },
          { id: 'width', header: 'Width', cell: (item) => item.width, width: 90 },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  variant="inline-link"
                  onClick={() => setEditing({ index: Number(item.id), widget: widgets[Number(item.id)] })}
                >
                  Edit widget
                </Button>
                <Button
                  variant="inline-link"
                  onClick={() => onChange(serializeDashboard(removeWidget(widgets, Number(item.id))))}
                >
                  Remove widget
                </Button>
              </SpaceBetween>
            ),
            width: 230,
          },
        ]}
        empty={<Box textAlign="center">No widgets yet. Add a widget to build the dashboard.</Box>}
      />
      <FormField label="Dashboard body (JSON)" description="The body the console sends with PutDashboard.">
        <Textarea rows={10} value={body} onChange={({ detail }) => onChange(detail.value)} />
      </FormField>
    </SpaceBetween>
  )
}
