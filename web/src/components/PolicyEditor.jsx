// The shared policy surfaces: a JSON/form editor, the statement table and a read-only view.
import { useState } from 'react'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Container from '@cloudscape-design/components/container'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Textarea from '@cloudscape-design/components/textarea'
import { policyCondition, policyStatements, policyValue } from '../policy'
import TableScroll from './TableScroll'

function listText(value) {
  return Array.isArray(value) ? value.join(', ') : String(value ?? '')
}

function splitList(raw) {
  const items = String(raw)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  return items.length <= 1 ? items[0] || '' : items
}

export function PolicyEditor({
  value,
  onChange,
  label = 'Policy document (JSON)',
  description,
  constraintText,
  rows = 10,
  mode = 'identity',
}) {
  const [view, setView] = useState('json')
  let doc = null
  let parseError = ''
  try {
    doc = JSON.parse(value)
  } catch (err) {
    parseError = `Invalid JSON: ${err.message}`
  }
  const hasPrincipal = mode === 'trust' || mode === 'resource'
  const modes = (
    <SpaceBetween direction="horizontal" size="xs">
      <Button
        variant={view === 'form' ? 'primary' : 'normal'}
        disabled={Boolean(parseError)}
        onClick={() => setView('form')}
      >
        Form builder
      </Button>
      <Button
        variant={view === 'json' ? 'primary' : 'normal'}
        onClick={() => setView('json')}
      >
        JSON
      </Button>
    </SpaceBetween>
  )
  if (view === 'form' && !parseError) {
    const statements = policyStatements(doc)
    const edit = (change) => {
      const next = JSON.parse(JSON.stringify(doc))
      next.Statement = policyStatements(next)
      change(next)
      onChange(JSON.stringify(next, null, 2))
    }
    return (
      <SpaceBetween size="s">
        {modes}
        <FormField label="Version">
          <Input
            value={doc.Version || ''}
            onChange={({ detail }) =>
              edit((next) => {
                next.Version = detail.value
              })
            }
          />
        </FormField>
        {statements.map((statement, index) => {
          const principal = statement.Principal
          const kind =
            principal === '*'
              ? '*'
              : principal && typeof principal === 'object'
                ? Object.keys(principal)[0] || 'Service'
                : 'Service'
          const principalValue =
            principal === '*'
              ? '*'
              : typeof principal === 'string'
                ? principal
                : principal?.[kind] ?? ''
          return (
            <Container
              key={index}
              header={
                <Header
                  variant="h3"
                  actions={
                    <Button
                      variant="inline-link"
                      onClick={() =>
                        edit((next) => {
                          next.Statement.splice(index, 1)
                        })
                      }
                    >
                      Remove statement
                    </Button>
                  }
                >
                  Statement {index + 1}
                </Header>
              }
            >
              <SpaceBetween size="m">
                <FormField label="Effect">
                  <Select
                    selectedOption={{
                      label: statement.Effect || 'Allow',
                      value: statement.Effect || 'Allow',
                    }}
                    options={[
                      { label: 'Allow', value: 'Allow' },
                      { label: 'Deny', value: 'Deny' },
                    ]}
                    onChange={({ detail }) =>
                      edit((next) => {
                        next.Statement[index].Effect = detail.selectedOption.value
                      })
                    }
                  />
                </FormField>
                {hasPrincipal && (
                  <SpaceBetween direction="horizontal" size="m">
                    <FormField label="Principal type">
                      <Select
                        selectedOption={{
                          label: kind === '*' ? 'Everyone (*)' : kind,
                          value: kind,
                        }}
                        options={['Service', 'AWS', 'Federated', '*'].map((item) => ({
                          label: item === '*' ? 'Everyone (*)' : item,
                          value: item,
                        }))}
                        onChange={({ detail }) =>
                          edit((next) => {
                            const selected = detail.selectedOption.value
                            next.Statement[index].Principal =
                              selected === '*'
                                ? '*'
                                : { [selected]: principalValue || '' }
                          })
                        }
                      />
                    </FormField>
                    <FormField label="Principal">
                      <Input
                        value={listText(principalValue)}
                        disabled={kind === '*'}
                        placeholder="lambda.amazonaws.com"
                        onChange={({ detail }) =>
                          edit((next) => {
                            next.Statement[index].Principal = {
                              [kind]: splitList(detail.value),
                            }
                          })
                        }
                      />
                    </FormField>
                  </SpaceBetween>
                )}
                <FormField label="Actions (comma separated)">
                  <Input
                    value={listText(statement.Action)}
                    placeholder="s3:GetObject"
                    onChange={({ detail }) =>
                      edit((next) => {
                        next.Statement[index].Action = splitList(detail.value)
                      })
                    }
                  />
                </FormField>
                {mode !== 'trust' && (
                  <FormField label="Resources (comma separated)">
                    <Input
                      value={listText(statement.Resource)}
                      placeholder="*"
                      onChange={({ detail }) =>
                        edit((next) => {
                          next.Statement[index].Resource = splitList(detail.value)
                        })
                      }
                    />
                  </FormField>
                )}
              </SpaceBetween>
            </Container>
          )
        })}
        <Button
          onClick={() =>
            edit((next) => {
              next.Statement.push(
                hasPrincipal
                  ? { Effect: 'Allow', Principal: { Service: '' }, Action: '' }
                  : { Effect: 'Allow', Action: '', Resource: '*' },
              )
            })
          }
        >
          Add statement
        </Button>
        <Box color="text-body-secondary" fontSize="body-s">
          Conditions and advanced fields stay in the JSON view.
        </Box>
      </SpaceBetween>
    )
  }
  return (
    <SpaceBetween size="s">
      {modes}
      <FormField
        label={label}
        description={description}
        constraintText={constraintText}
        errorText={value && value.trim() ? parseError : ''}
      >
        <Textarea
          rows={rows}
          value={value}
          placeholder='{"Version": "2012-10-17", "Statement": []}'
          onChange={({ detail }) => onChange(detail.value)}
        />
      </FormField>
    </SpaceBetween>
  )
}

/** The statement table every resource-policy surface renders. */
export function PolicyStatements({
  statements = [],
  actions,
  empty = <Box textAlign="center">No statements.</Box>,
  minWidth = 680,
  ...tableProps
}) {
  const rows = statements.map((statement, index) => ({
    ...statement,
    rowKey: `${statement.Sid || 'statement'}-${index}`,
  }))
  const columns = [
    { id: 'sid', header: 'Statement ID', cell: (row) => row.Sid || '\u2014', width: 180 },
    { id: 'effect', header: 'Effect', cell: (row) => row.Effect || '\u2014', width: 90 },
    { id: 'principal', header: 'Principal', cell: (row) => policyValue(row.Principal) },
    { id: 'action', header: 'Action', cell: (row) => policyValue(row.Action) },
    { id: 'resource', header: 'Resource', cell: (row) => policyValue(row.Resource) },
    { id: 'condition', header: 'Condition', cell: (row) => policyCondition(row.Condition) },
  ]
  if (actions) {
    columns.push({
      id: 'actions',
      header: '',
      width: 110,
      cell: (row) => (
        <div className="table-actions">{actions(row)}</div>
      ),
    })
  }
  return (
    <TableScroll minWidth={minWidth}>
      <Table
        {...tableProps}
        items={rows}
        trackBy={(row) => row.rowKey}
        columnDefinitions={columns}
        empty={empty}
      />
    </TableScroll>
  )
}

/** A read-only policy document with the shared label and text treatment. */
export function PolicyView({ value, label = 'Policy document (JSON)', rows = 14 }) {
  return (
    <FormField label={label}>
      <Textarea rows={rows} value={value || ''} readOnly />
    </FormField>
  )
}
