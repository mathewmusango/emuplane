// AWS Lambda: the Create function page, with a scratch zip or a container image package.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import FileUpload from '@cloudscape-design/components/file-upload'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Textarea from '@cloudscape-design/components/textarea'
import { ResourceSelect, roleOptions, useBrowseRows } from '../components/ResourcePicker'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import {
  ARCHITECTURES,
  RUNTIMES,
  payloadOf,
  readBase64,
  reply,
  run,
  useFlash,
} from './lambdaShared'

const SOURCES = [
  { label: 'Author from scratch', value: 'scratch' },
  { label: 'Container image', value: 'image' },
]

export function LambdaCreate() {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [busy, setBusy] = useState(false)
  const [source, setSource] = useState('scratch')
  const [name, setName] = useState('')
  const [runtime, setRuntime] = useState(RUNTIMES[0])
  const [architecture, setArchitecture] = useState(ARCHITECTURES[0])
  const [role, setRole] = useState(`arn:aws:iam::${account}:role/lambda-role`)
  const [handler, setHandler] = useState('index.handler')
  const [imageUri, setImageUri] = useState('')
  const [description, setDescription] = useState('')
  const [memory, setMemory] = useState('128')
  const [timeout, setTimeoutValue] = useState('3')
  const [environment, setEnvironment] = useState('')
  const [durable, setDurable] = useState(false)
  const [executionTimeout, setExecutionTimeout] = useState('900')
  const [files, setFiles] = useState([])
  const [error, setError] = useState('')
  const iamRows = useBrowseRows('iam', region)
  const roles = roleOptions(iamRows)

  const ready =
    name.trim() &&
    role.trim() &&
    (source === 'image' ? imageUri.trim() : runtime?.value && files.length > 0)

  const create = async () => {
    if (!ready) return
    setBusy(true)
    setError('')
    try {
      const params = {
        FunctionName: name.trim(),
        Role: role.trim(),
        Description: description.trim(),
        MemorySize: memory.trim(),
        Timeout: timeout.trim(),
        Environment: environment.trim(),
        Publish: false,
      }
      if (source === 'image') {
        params.ImageUri = imageUri.trim()
      } else {
        params.Runtime = runtime.value
        params.Handler = handler.trim()
        params.Architectures = architecture.value
        params.ZipFile = await readBase64(files[0])
      }
      if (durable) {
        params.Durable = true
        params.ExecutionTimeout = executionTimeout.trim()
      }
      const answer = await run({
        account,
        region,
        service: 'lambda',
        operation: 'create-function',
        params,
      })
      const problem = reply(answer, `create ${name.trim()}`)
      if (problem) {
        setError(problem)
        addFlash('error', problem)
        return
      }
      const created = payloadOf(answer)
      navigate(
        `/lambda/functions/${encodeURIComponent(created.FunctionName || name.trim())}?region=${region}`,
        { state: { created: created.FunctionName || name.trim() } },
      )
    } catch (err) {
      setError(err.message)
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell
      breadcrumbs={[
        { text: 'Lambda', href: `/lambda/home?region=${region}` },
        { text: 'Functions', href: `/lambda/home?region=${region}` },
        { text: 'Create function' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="Create a function from a zip package or a container image."
          >
            Create function
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/lambda/home?region=${region}`)}>
                  Cancel
                </Button>
                <Button variant="primary" loading={busy} disabled={!ready} onClick={create}>
                  Create function
                </Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              {error && <Alert type="error">{error}</Alert>}
              <Container header={<Header variant="h2">Basic information</Header>}>
                <SpaceBetween size="m">
                  <FormField label="Function name" constraintText="Required">
                    <Input
                      value={name}
                      placeholder="my-function"
                      onChange={({ detail }) => setName(detail.value)}
                    />
                  </FormField>
                  <FormField label="Package type">
                    <RadioGroup
                      value={source}
                      onChange={({ detail }) => setSource(detail.value)}
                      items={SOURCES}
                    />
                  </FormField>
                  {source === 'scratch' ? (
                    <ColumnLayout columns={2}>
                      <FormField label="Runtime">
                        <Select
                          selectedOption={runtime}
                          onChange={({ detail }) => setRuntime(detail.selectedOption)}
                          options={RUNTIMES}
                        />
                      </FormField>
                      <FormField label="Architecture">
                        <Select
                          selectedOption={architecture}
                          onChange={({ detail }) => setArchitecture(detail.selectedOption)}
                          options={ARCHITECTURES}
                        />
                      </FormField>
                      <FormField label="Handler" description="The file and function, for example index.handler.">
                        <Input
                          value={handler}
                          onChange={({ detail }) => setHandler(detail.value)}
                        />
                      </FormField>
                    </ColumnLayout>
                  ) : (
                    <FormField label="Container image URI" constraintText="Required">
                      <Input
                        value={imageUri}
                        placeholder="123456789012.dkr.ecr.us-east-1.amazonaws.com/repo:latest"
                        onChange={({ detail }) => setImageUri(detail.value)}
                      />
                    </FormField>
                  )}
                  <ResourceSelect
                    label="Execution role ARN"
                    value={role}
                    onChange={setRole}
                    options={roles}
                    placeholder="Choose an IAM role"
                    constraintText="Required"
                    empty="No IAM roles exist in this account."
                  />
                </SpaceBetween>
              </Container>
              <Container header={<Header variant="h2">Code source</Header>}>
                {source === 'scratch' ? (
                  <FileUpload
                    value={files}
                    onChange={({ detail }) => setFiles(detail.value)}
                    accept=".zip,application/zip"
                    showFileSize
                    constraintText="One zip archive, sent as base64 to CreateFunction."
                    i18nStrings={{
                      uploadButtonText: () => 'Upload zip',
                      dropzoneText: () => 'Drop a zip file here, or choose one',
                      removeFileAriaLabel: (index) => `Remove file ${index + 1}`,
                      limitShowFewer: 'Show fewer files',
                      limitShowMore: 'Show more files',
                      errorIconAriaLabel: 'Error',
                      warningIconAriaLabel: 'Warning',
                    }}
                  />
                ) : (
                  <Box color="text-body-secondary">
                    The emulator pulls the container image and invokes it through its runtime interface.
                  </Box>
                )}
              </Container>
              <Container header={<Header variant="h2">Additional configuration</Header>}>
                <SpaceBetween size="m">
                  <FormField label="Description">
                    <Input
                      value={description}
                      onChange={({ detail }) => setDescription(detail.value)}
                    />
                  </FormField>
                  <ColumnLayout columns={2}>
                    <FormField label="Memory (MB)">
                      <Input
                        type="number"
                        value={memory}
                        onChange={({ detail }) => setMemory(detail.value)}
                      />
                    </FormField>
                    <FormField label="Timeout (seconds)">
                      <Input
                        type="number"
                        value={timeout}
                        onChange={({ detail }) => setTimeoutValue(detail.value)}
                      />
                    </FormField>
                  </ColumnLayout>
                  <FormField
                    label="Environment variables"
                    description="Comma-separated KEY=value pairs, for example TEAM=ops, STAGE=dev."
                  >
                    <Textarea
                      value={environment}
                      rows={2}
                      onChange={({ detail }) => setEnvironment(detail.value)}
                    />
                  </FormField>
                  <Checkbox
                    checked={durable}
                    onChange={({ detail }) => setDurable(detail.checked)}
                  >
                    Enable durable execution
                  </Checkbox>
                  {durable && (
                    <FormField label="Durable execution timeout (seconds)">
                      <Input
                        type="number"
                        value={executionTimeout}
                        onChange={({ detail }) => setExecutionTimeout(detail.value)}
                      />
                    </FormField>
                  )}
                </SpaceBetween>
              </Container>
            </SpaceBetween>
          </Form>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
