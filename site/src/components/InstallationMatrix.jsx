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

function ComposeSteps({ runtime, shape }) {
  const compose = COMPOSE[runtime]
  const { env, file } = FILES[shape]
  const all = `${compose} --env-file ${env} -f ${file}`
  const services = shape === 'full' ? 'emuplane' : 'web gateway'
  return (
    <>
      <p>Bring the stack up:</p>
      <CodeBlock language="bash">{`cp .env.all.example ${env}
${all} up -d`}</CodeBlock>
      <p>Check it, then follow the console and gateway logs:</p>
      <CodeBlock language="bash">{`${all} ps
curl -fsS http://127.0.0.1:4570/readyz
${all} logs -f ${services}`}</CodeBlock>
      <p>Stop it; the named volumes keep the emulator&apos;s data:</p>
      <CodeBlock language="bash">{`${all} down`}</CodeBlock>
    </>
  )
}

function KubernetesSteps({ shape }) {
  const extra =
    shape === 'microservices'
      ? ' \\\n  --set global.microservices.enabled=true'
      : ''
  const reach =
    shape === 'full'
      ? 'kubectl -n emuplane port-forward service/emuplane 4570 4571'
      : 'kubectl -n emuplane port-forward service/web 4570 &\nkubectl -n emuplane port-forward service/gateway 4571'
  return (
    <>
      <p>Install the published chart:</p>
      <CodeBlock language="bash">{`helm repo add emuplane https://mathewmusango.github.io/emuplane/charts
helm repo update
helm install emuplane emuplane/emuplane \\
  --namespace emuplane --create-namespace${extra}`}</CodeBlock>
      <p>Wait for the pods, then reach the console and the gateway:</p>
      <CodeBlock language="bash">{`kubectl -n emuplane get pods
${reach}`}</CodeBlock>
      <p>Remove the release when you are done:</p>
      <CodeBlock language="bash">{`helm uninstall emuplane -n emuplane`}</CodeBlock>
    </>
  )
}

function RuntimeTabs({ shape, defaultRuntime }) {
  return (
    <Tabs groupId="installation-runtime" defaultValue={defaultRuntime}>
      <TabItem value="docker" label="Docker">
        <ComposeSteps runtime="docker" shape={shape} />
      </TabItem>
      <TabItem value="podman" label="Podman">
        <ComposeSteps runtime="podman" shape={shape} />
      </TabItem>
      <TabItem value="kubernetes" label="Kubernetes">
        <KubernetesSteps shape={shape} />
      </TabItem>
    </Tabs>
  )
}

export default function InstallationMatrix({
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
