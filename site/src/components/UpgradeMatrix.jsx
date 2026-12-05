import React from 'react'
import Tabs from '@theme/Tabs'
import TabItem from '@theme/TabItem'
import CodeBlock from '@theme/CodeBlock'

const COMPOSE = {
  docker: 'docker compose',
  podman: 'podman-compose',
}

const FILES = {
  full: { env: '.env.all', file: 'docker-compose.all.yml' },
  microservices: { env: '.env.roles', file: 'docker-compose.roles.yml' },
}

function ComposeUpgrade({ runtime, shape }) {
  const compose = COMPOSE[runtime]
  const { env, file } = FILES[shape]
  return (
    <>
      <p>The compose file pins the release, so pull and recreate:</p>
      <CodeBlock language="bash">{`git pull
${compose} --env-file ${env} -f ${file} up -d`}</CodeBlock>
      <p>
        Pinning the tag in your own override moves the same way: change it, then run the
        same <code>up</code>.
      </p>
    </>
  )
}

function ComposeTabs({ runtime }) {
  return (
    <Tabs groupId="installation-shape" defaultValue="full">
      <TabItem value="full" label="One image">
        <ComposeUpgrade runtime={runtime} shape="full" />
      </TabItem>
      <TabItem value="microservices" label="Microservices">
        <ComposeUpgrade runtime={runtime} shape="microservices" />
      </TabItem>
    </Tabs>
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
      </TabItem>
      <TabItem value="argo-cd" label="Argo CD">
        <p>
          Sync both Applications — <code>ministack</code> first, then <code>emuplane</code>.
          Nothing needs deleting before the sync for the same reason.
        </p>
      </TabItem>
    </Tabs>
  )
}

export default function UpgradeMatrix({ defaultRuntime = 'docker' }) {
  return (
    <Tabs groupId="upgrade-runtime" defaultValue={defaultRuntime}>
      <TabItem value="docker" label="Docker">
        <ComposeTabs runtime="docker" />
      </TabItem>
      <TabItem value="podman" label="Podman">
        <ComposeTabs runtime="podman" />
      </TabItem>
      <TabItem value="kubernetes" label="Kubernetes">
        <KubernetesUpgrade />
      </TabItem>
    </Tabs>
  )
}
