import React from 'react'
import Tabs from '@theme/Tabs'
import TabItem from '@theme/TabItem'
import CodeBlock from '@theme/CodeBlock'

const COMPOSE = {
  docker: 'docker compose',
  podman: 'podman-compose',
}

const FILE = { env: '.env.all', file: 'docker-compose.all.yml' }

function ComposeUpgrade({ runtime }) {
  const compose = COMPOSE[runtime]
  const { env, file } = FILE
  return (
    <>
      <p>The compose file pins the release, so pull and recreate:</p>
      <CodeBlock language="bash">{`git pull
${compose} --env-file ${env} -f ${file} up -d`}</CodeBlock>
      <p>
        A deployment that pins the tag in its own overlay can point at a version directly,
        without waiting for a repository change:
      </p>
      <CodeBlock language="yaml" title="docker-compose.override.yml">{`services:
  emuplane:
    image: ghcr.io/mathewmusango/emuplane:0.14.0`}</CodeBlock>
      <CodeBlock language="bash">{`${compose} --env-file ${env} -f ${file} up -d`}</CodeBlock>
    </>
  )
}

function KubernetesUpgrade() {
  return (
    <Tabs groupId="upgrade-method" defaultValue="helm">
      <TabItem value="helm" label="Helm">
        <p>
          Move both releases; <code>--reuse-values</code> keeps the settings you installed
          with. The Job&apos;s name carries a hash of its inputs, so a new chart version is
          a new Job — there is nothing to delete first.
        </p>
        <CodeBlock language="bash">{`helm repo update
helm upgrade ministack emuplane/ministack \\
  --namespace ministack --reuse-values
helm upgrade emuplane emuplane/emuplane \\
  --namespace emuplane --reuse-values`}</CodeBlock>
        <p>
          A deployment that pins the release in its own overlay can point at a version
          directly. Replace <code>X.Y.Z</code> with the release you are moving to; the three
          role images carry the <code>-web</code>, <code>-gateway</code> and{' '}
          <code>-bootstrap</code> suffixes, so the tag is set per workload.
        </p>
        <CodeBlock language="bash">{`helm upgrade emuplane oci://ghcr.io/mathewmusango/charts/emuplane \\
  --version X.Y.Z \\
  --namespace emuplane --reuse-values \\
  --set web.image.tag=0.14.0-web \\
  --set gateway.image.tag=0.14.0-gateway \\
  --set bootstrap.image.tag=0.14.0-bootstrap`}</CodeBlock>
      </TabItem>
      <TabItem value="argo-cd" label="Argo CD">
        <p>
          Sync both Applications — <code>ministack</code> first, then <code>emuplane</code>.
          Nothing needs deleting before the sync for the same reason.
        </p>
        <p>
          To move a release, change the Application&apos;s <code>targetRevision</code>; the
          images follow the chart.
        </p>
      </TabItem>
    </Tabs>
  )
}

export default function UpgradeMatrix({ defaultRuntime = 'docker' }) {
  return (
    <Tabs groupId="upgrade-runtime" defaultValue={defaultRuntime}>
      <TabItem value="docker" label="Docker">
        <ComposeUpgrade runtime="docker" />
      </TabItem>
      <TabItem value="podman" label="Podman">
        <ComposeUpgrade runtime="podman" />
      </TabItem>
      <TabItem value="kubernetes" label="Kubernetes">
        <KubernetesUpgrade />
      </TabItem>
    </Tabs>
  )
}
