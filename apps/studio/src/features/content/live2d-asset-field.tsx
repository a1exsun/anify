import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'

export function Live2dAssetField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  const [request, setRequest] = useState<{ url: string }>()
  const [status, setStatus] = useState('')
  const previewUrl = resolveAnifyAssetUrl(value, 'rig')

  useEffect(() => {
    if (!request || request.url !== previewUrl) return
    const controller = new AbortController()
    void fetch(request.url, { signal: controller.signal, credentials: 'omit' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const rig = await response.json()
        if (
          rig?.schema !== 2 ||
          !Number.isFinite(rig.canvasWidth) ||
          rig.canvasWidth <= 0 ||
          !Number.isFinite(rig.canvasHeight) ||
          rig.canvasHeight <= 0 ||
          !Array.isArray(rig.parts) ||
          !rig.parts.length ||
          rig.parts.length > 128 ||
          rig.parts.some(
            (part: { src?: unknown } | null) => typeof part?.src !== 'string'
          )
        ) {
          throw new Error('Expected schema 2, canvas dimensions and PNG parts.')
        }
        await Promise.all(
          rig.parts.map(async (part: { src: string }) => {
            const texture = new URL(part.src, response.url)
            if (
              !['http:', 'https:'].includes(texture.protocol) ||
              texture.username ||
              texture.password
            ) {
              throw new Error('Invalid texture URL.')
            }
            const png = await fetch(texture, {
              signal: controller.signal,
              credentials: 'omit',
            })
            if (!png.ok)
              throw new Error(`Texture HTTP ${png.status}: ${texture.pathname}`)
            const blob = await png.blob()
            const signature = new Uint8Array(
              await blob.slice(0, 8).arrayBuffer()
            )
            if (signature.join(',') !== '137,80,78,71,13,10,26,10') {
              throw new Error(`Expected PNG: ${texture.pathname}`)
            }
          })
        )
        if (!controller.signal.aborted) {
          setStatus(
            `Schema 2 · ${rig.canvasWidth} × ${rig.canvasHeight} · ${rig.parts.length} parts`
          )
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setStatus(
            error instanceof Error ? error.message : 'Rig validation failed.'
          )
        }
      })
    return () => controller.abort()
  }, [request, previewUrl])

  return (
    <div className='space-y-2 md:col-span-2'>
      <Label htmlFor={id}>Live2D rig URL or Anify Assets path</Label>
      <div className='flex gap-2'>
        <Input
          id={id}
          value={value}
          placeholder='anthromyth/live2d/lyra/rig.json'
          onChange={(event) => {
            setRequest(undefined)
            setStatus('')
            onChange(event.target.value)
          }}
          onBlur={() => {
            const normalized = normalizeAnifyAssetUrl(value, 'rig')
            if (normalized !== value) onChange(normalized)
          }}
        />
        <Button
          type='button'
          variant='outline'
          disabled={!previewUrl}
          onClick={() => {
            if (!previewUrl) return
            setStatus('Checking manifest…')
            setRequest({ url: previewUrl })
          }}
        >
          Check rig
        </Button>
      </div>
      <p role='status' className='text-xs text-muted-foreground'>
        {value.trim() && !previewUrl
          ? 'Enter a .json URL or asset path.'
          : status}
      </p>
    </div>
  )
}
