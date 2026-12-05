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

function KubernetesUpgrade({ shape }) {
  const extra =
    shape === 'microservices'
      ? ' \\\n  --set global.microservices.enabled=true'
      : ''
  return (
    <>
      <p>A completed Job&apos;s pod template is immutable, so remove it first:</p>
      <CodeBlock language="bash">{`kubectl -n emuplane delete job bootstrap`}</CodeBlock>
      <p>
        Then move the release to the new chart; <code>--reuse-values</code> keeps the
        settings you installed with:
      </p>
      <CodeBlock language="bash">{`helm repo update
helm upgrade emuplane emuplane/emuplane \\
  --namespace emuplane --reuse-values${extra}`}</CodeBlock>
      <p>Under Argo CD, delete the Job and sync the Application instead.</p>
    </>
  )
}

function RuntimeTabs({ shape, defaultRuntime }) {
  return (
    <Tabs groupId="installation-runtime" defaultValue={defaultRuntime}>
      <TabItem value="docker" label="Docker">
        <ComposeUpgrade runtime="docker" shape={shape} />
      </TabItem>
      <TabItem value="podman" label="Podman">
        <ComposeUpgrade runtime="podman" shape={shape} />
      </TabItem>
      <TabItem value="kubernetes" label="Kubernetes">
        <KubernetesUpgrade shape={shape} />
      </TabItem>
    </Tabs>
  )
}

export default function UpgradeMatrix({
  defaultShape = 'full',
  defaultRuntime = 'docker',
}) {
  return (
    <Tabs groupId="installation-shape" defaultValue={defaultShape}>
      <TabItem value="full" label="Full (one image)">
        <RuntimeTabs shape="full" defaultRuntime={defaultRuntime} />
      </TabItem>
      <TabItem value="microservices" label="Microservices (role images)">
        <RuntimeTabs
          shape="microservices"
          defaultRuntime={defaultRuntime}
        />
      </TabItem>
    </Tabs>
  )
}
