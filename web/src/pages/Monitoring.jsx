// CloudWatch Metrics: metric discovery and queries, alarms (metric and composite) and dashboards.
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Header from '@cloudscape-design/components/header'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Tabs from '@cloudscape-design/components/tabs'
import { AlarmsPanel, DashboardsPanel, MetricsPanel } from '../components/Monitoring'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

export function MonitoringMetrics() {
  const { region } = useSession()
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Metrics' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Metrics, alarms and dashboards in this account and the region the console is reading. Metrics are published over PutMetricData and queried with GetMetricData or GetMetricStatistics."
          >
            All metrics
          </Header>
        }
      >
        <MetricsPanel title="Metrics" description="Discover metrics in this account and region, then query a series or publish a datum." />
      </ContentLayout>
    </Shell>
  )
}

export function MonitoringAlarms() {
  const { region } = useSession()
  const [tab, setTab] = useState('metric')
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Alarms' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Alarms watch a metric or combine other alarms. The console reads history, sets state, enables or disables actions, tags an alarm and deletes it."
          >
            Alarms
          </Header>
        }
      >
        <SpaceBetween size="l">
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: 'metric',
                label: 'Metric alarms',
                content: (
                  <AlarmsPanel
                    alarmTypes={['MetricAlarm']}
                    title="Metric alarms"
                    description="Alarms that watch one CloudWatch metric."
                  />
                ),
              },
              {
                id: 'composite',
                label: 'Composite alarms',
                content: (
                  <AlarmsPanel
                    alarmTypes={['CompositeAlarm']}
                    title="Composite alarms"
                    description="Alarms whose rule combines other metric or composite alarms."
                  />
                ),
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function MonitoringDashboards() {
  const { region } = useSession()
  const { pathname } = useLocation()
  const pageBase = pathname.startsWith('/cloudwatch') ? '/cloudwatch/dashboards' : ''
  return (
    <Shell
      breadcrumbs={[
        { text: 'CloudWatch', href: `/cloudwatch/home?region=${region}` },
        { text: 'Dashboards' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="CloudWatch dashboards are JSON bodies stored in the account and region. The console creates, reads, updates and deletes them."
          >
            Dashboards
          </Header>
        }
      >
        <DashboardsPanel pageBase={pageBase} />
      </ContentLayout>
    </Shell>
  )
}
