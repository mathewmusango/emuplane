// The CloudFormation areas the emulator has no operations for. Each keeps its AWS columns,
// filters and actions greyed behind the notice naming what the emulator cannot run.
import { useState } from 'react'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Tabs from '@cloudscape-design/components/tabs'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Toggle from '@cloudscape-design/components/toggle'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { cfnBreadcrumbs } from './cloudformationShared'

// Every area: its AWS title, the operations the emulator lacks, and the controls AWS shows.
const AREAS = {
  'stack-refactors': {
    title: 'Stack refactors',
    description:
      'Stack refactor lets you move resources between stacks or split a large stack into smaller ones. For operations involving 2 stacks, you can use the console. For 3 to 5 stacks, use the CLI.',
    ops: 'The emulator does not implement the stack-refactor operations (StartStackRefactor, DescribeStackRefactor, ExecuteStackRefactor and the rest), so no refactor can be started or read here.',
    actions: ['Start stack refactor'],
    filter: 'Search stack refactors',
    columns: [
      'Stack refactor Id',
      'Status',
      'Execution status',
      'Description',
      'Status reason',
      'Execution status reason',
    ],
    empty: 'No stack refactors for this account and Region.',
    footnote:
      'Stack refactors are deleted after 90 days. Executing a stack refactor deactivates all older stack refactors for the same stacks.',
  },
  'iac-generator': {
    title: 'IaC generator',
    description:
      'IaC generator makes it easy to generate infrastructure as code (IaC) configuration files, such as CloudFormation templates, from resources provisioned in your account.',
    ops: 'The emulator does not implement the resource-scan operations (StartResourceScan, DescribeResourceScan, ListResourceScanResources, CreateGeneratedTemplate and the rest), so there is nothing to scan or generate here.',
    steps: [
      'Step 1. Scan account resources',
      'Step 2. Create CloudFormation template',
      'Step 3. Import to CloudFormation or CDK',
    ],
    tabs: ['Scan summary', 'Templates'],
    pairs: [
      ['Last completed scan', '-'],
      ['Days until expiry', '-'],
      ['Last attempted scan', '-'],
      ['Resources scanned', '0'],
      ['Scan status', '-'],
      ['Selected scan ID (active)', '-'],
      ['Scan type', '-'],
    ],
  },
  hooks: {
    title: 'Hooks overview',
    description:
      'Enable customers to proactively evaluate infrastructure as code and enforce organizational best practices and rules with Hooks.',
    ops: 'The emulator does not implement Hooks or proactive controls (the control-registry and invocation operations), so no control can evaluate a stack operation here.',
    actions: ['Hooks documentation', 'Get started'],
    tiles: [
      ['Target', 'Choose the stack operations, change sets and resource types a control evaluates.'],
      ['Evaluate', 'Controls run as Lambda functions, CloudFormation Guard rules or AWS-managed controls.'],
      ['Enforce', 'A failing control stops the operation, or records a warning in Warn mode.'],
    ],
  },
  'hook-invocations': {
    title: 'Invocation summary',
    description:
      'View any past invocations for this account and Region in reverse chronological order (newest first). This history is available for up to 90 days.',
    ops: 'The emulator does not implement Hook invocations, so no control ever ran and nothing is recorded.',
    actions: ['Create a Hook'],
    filter: 'Search Invocations',
    columns: [
      'Invocation ID',
      'Control',
      'Target',
      'Enforcement mode',
      'Result',
      'Invocation time',
      'Result message',
    ],
    empty: 'No invocations in this Region',
  },
  'hooks-controls': {
    title: 'Hooks',
    description:
      'Proactively evaluate your infrastructure as code with controls, and enforce organizational best practices and rules.',
    ops: 'The emulator does not implement Hooks or proactive controls, so the control list and the enforcement counts are empty here.',
    actions: ['Create a Hook'],
    filter: 'Find controls',
    columns: [
      'Name',
      'Description',
      'Enforcement mode',
      'Targets',
      'Status',
      'Resource types',
      'Last updated',
    ],
    empty: 'No controls in this Region',
    counts: [
      ['Fail', '0', 'The operation stops when the control fails, and the finding is recorded.'],
      ['Warn', '0', 'The operation continues when the control fails, and a warning is recorded.'],
      ['Enabled', '0', 'The control evaluates the stack operations or change sets it targets.'],
      ['Disabled', '0', 'The control stops evaluating. Findings it already recorded are kept.'],
    ],
  },
  'registry-public': {
    title: 'Registry: Public extensions',
    description:
      'The CloudFormation registry lets you manage the extensions that are available for use in your CloudFormation account. Public extensions are those publicly published in the registry for use by all CloudFormation users.',
    ops: 'The emulator does not implement the registry operations (ListTypes, DescribeType, ActivateType, RegisterType and the rest), so the public catalogue cannot be read here.',
    facets: [
      ['Extension type', ['Resource types', 'Modules', 'Hooks']],
      ['Publisher', ['AWS', 'Third party']],
    ],
    filter: 'Search by extension prefix (eg. AWS::S3)',
    actions: ['Activate'],
  },
  'registry-activated': {
    title: 'Registry: Activated extensions',
    description:
      'Activated extensions are those available to use on your account. This includes all extensions published by Amazon, all extensions published privately to your account, and activated extensions from third parties that you have explicitly activated.',
    ops: 'The emulator does not implement the registry operations (ListTypes with the activated filter, DescribeType and the rest), so the activated catalogue cannot be read here.',
    actions: ['Actions'],
    filter: 'Search by extension prefix (eg. AWS::S3)',
    tabs: ['Resource types', 'Modules', 'Hooks'],
    columns: ['Resource types', 'Default version', 'Registry', 'Publisher', 'Description'],
    empty: 'No activated extensions in this Region',
  },
  'registry-publisher': {
    title: 'Registry: Publisher',
    description:
      'This account must be registered as a publisher in order to publish extensions to the CloudFormation registry.',
    ops: 'The emulator does not implement the registry publisher operations (RegisterPublisher, DescribePublisher and the rest), so this account cannot be registered here.',
    actions: ['Register publisher'],
    empty: 'This account is not registered as a publisher.',
  },
  spotlight: {
    title: 'CloudFormation Spotlight',
    description:
      'Watch this space as we share use cases and features that will help you get the most out of AWS CloudFormation.',
    ops: 'Spotlight is an AWS editorial feed. The emulator serves no feed, so the cards are absent here.',
    controls: ['Filter by', 'Sort by'],
  },
}

// The table-first areas: AWS columns, the search box and the actions, all greyed.
function AreaTable({ area }) {
  return (
    <ConsoleTable
      tableId={`cfn-${area.title}`}
      items={[]}
      itemNoun="rows"
      preferencesTitle="Preferences"
      filterPlaceholder={area.filter}
      header={
        <Header
          counter="(0)"
          actions={
            area.actions && (
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" disabled />
                {area.actions.map((label) => (
                  <Button key={label} disabled>
                    {label}
                  </Button>
                ))}
              </SpaceBetween>
            )
          }
        >
          {area.title.replace('Registry: ', '')}
        </Header>
      }
      columnDefinitions={area.columns.map((header) => ({
        id: header,
        header,
        cell: () => '\u2014',
      }))}
      empty={<Box textAlign="center">{area.empty}</Box>}
    />
  )
}

function AreaTabs({ area }) {
  const [tab, setTab] = useState(area.tabs[0])
  return (
    <Tabs
      activeTabId={tab}
      onChange={({ detail }) => setTab(detail.activeTabId)}
      tabs={area.tabs.map((label) => ({
        id: label,
        label,
        content: area.columns ? (
          <AreaTable area={area} />
        ) : (
          <Container header={<Header>{label}</Header>}>
            <Box color="text-body-secondary">No rows in this tab.</Box>
          </Container>
        ),
      }))}
    />
  )
}

export function CloudFormationArea({ area: key }) {
  const { region } = useSession()
  const area = AREAS[key]
  const report = area.ops

  return (
    <Shell
      activeHref={`/cloudformation/${key}`}
      breadcrumbs={cfnBreadcrumbs(region, { text: area.title })}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={area.description}
            actions={
              area.actions ? (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh" disabled />
                  {area.actions.map((label) => (
                    <Button key={label} disabled>
                      {label}
                    </Button>
                  ))}
                </SpaceBetween>
              ) : undefined
            }
          >
            {area.title}
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Alert type="info" header={`${area.title} is not available in this emulator`}>
            {report}
          </Alert>

          {area.tiles && (
            <Container header={<Header variant="h2">How it works</Header>}>
              <ColumnLayout columns={area.tiles.length} variant="text-grid">
                {area.tiles.map(([title, body]) => (
                  <div key={title}>
                    <Box variant="awsui-key-label">{title}</Box>
                    <Box color="text-body-secondary">{body}</Box>
                  </div>
                ))}
              </ColumnLayout>
            </Container>
          )}

          {area.steps && (
            <Container header={<Header variant="h2">How it works</Header>}>
              <ColumnLayout columns={3} variant="text-grid">
                {area.steps.map((step) => (
                  <div key={step}>
                    <Box variant="awsui-key-label">{step}</Box>
                    <Box color="text-body-secondary">
                      <Button disabled>Open</Button>
                    </Box>
                  </div>
                ))}
              </ColumnLayout>
            </Container>
          )}

          {area.counts && (
            <Container
              header={
                <Header
                  variant="h2"
                  description="Enforcement modes and statuses of the AWS-managed and custom controls in this account and Region."
                >
                  Enforcement overview
                </Header>
              }
            >
              <ColumnLayout columns={4} variant="text-grid">
                {area.counts.map(([label, count, body]) => (
                  <div key={label}>
                    <Box variant="awsui-key-label">{label}</Box>
                    <Box variant="awsui-key-label">{count}</Box>
                    <Box color="text-body-secondary">{body}</Box>
                  </div>
                ))}
              </ColumnLayout>
            </Container>
          )}

          {area.pairs && (
            <Container header={<Header variant="h2">Scans</Header>}>
              <ColumnLayout columns={3} variant="text-grid">
                {area.pairs.map(([label, value]) => (
                  <div key={label}>
                    <Box variant="awsui-key-label">{label}</Box>
                    <Box color="text-body-secondary">{value}</Box>
                  </div>
                ))}
              </ColumnLayout>
            </Container>
          )}

          {area.facets && (
            <Container
              header={
                <Header variant="h2" counter="(0)">
                  Extensions
                </Header>
              }
            >
              <SpaceBetween size="l">
                <SpaceBetween direction="horizontal" size="l">
                  {area.facets.map(([label, options]) => (
                    <FormField key={label} label={label}>
                      <Select
                        disabled
                        selectedOption={{ value: options[0], label: options[0] }}
                        options={options.map((option) => ({ value: option, label: option }))}
                      />
                    </FormField>
                  ))}
                  <FormField label="Search">
                    <Input disabled placeholder={area.filter} />
                  </FormField>
                </SpaceBetween>
                <Toggle disabled>View activated only</Toggle>
              </SpaceBetween>
            </Container>
          )}

          {area.controls && (
            <SpaceBetween direction="horizontal" size="l">
              {area.controls.map((label) => (
                <FormField key={label} label={label}>
                  <Select disabled selectedOption={{ value: '', label: 'All' }} options={[]} />
                </FormField>
              ))}
              <FormField label="Search">
                <Input disabled />
              </FormField>
            </SpaceBetween>
          )}

          {area.tabs && <AreaTabs area={area} />}
          {area.columns && !area.tabs && <AreaTable area={area} />}

          {area.empty && !area.columns && (
            <Container>
              <Box textAlign="center" color="text-body-secondary">
                {area.empty}
              </Box>
            </Container>
          )}

          {area.footnote && <Box color="text-body-secondary">{area.footnote}</Box>}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
