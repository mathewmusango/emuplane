// Key/value rows for stack parameters and tags: an icon adds a row, an icon removes it.
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Input from '@cloudscape-design/components/input'
import SpaceBetween from '@cloudscape-design/components/space-between'

export default function KeyValueEditor({
  items,
  onChange,
  noun,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
}) {
  const rows = items || []
  const lower = noun.toLowerCase()
  const update = (index, field, value) =>
    onChange(rows.map((row, position) => (position === index ? { ...row, [field]: value } : row)))
  return (
    <SpaceBetween size="xs">
      {rows.map((row, index) => (
        <SpaceBetween key={index} direction="horizontal" size="xs" alignItems="center">
          <Input
            value={row.key}
            onChange={({ detail }) => update(index, 'key', detail.value)}
            placeholder={keyPlaceholder}
            ariaLabel={`${noun} key ${index + 1}`}
          />
          <Input
            value={row.value}
            onChange={({ detail }) => update(index, 'value', detail.value)}
            placeholder={valuePlaceholder}
            ariaLabel={`${noun} value ${index + 1}`}
          />
          <Button
            variant="icon"
            iconName="close"
            ariaLabel={`Remove ${lower} ${index + 1}`}
            onClick={() => onChange(rows.filter((_, position) => position !== index))}
          />
        </SpaceBetween>
      ))}
      <Box>
        <Button
          variant="normal"
          iconName="add-plus"
          onClick={() => onChange([...rows, { key: '', value: '' }])}
        >
          Add {lower}
        </Button>
      </Box>
    </SpaceBetween>
  )
}
