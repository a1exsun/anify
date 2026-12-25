import { useEffect, useRef } from 'react'
import { sceneEditorBaseUrl } from '@/frame-policy'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

type SceneEditorTargets = {
  town: string[]
  adventure: string[]
}

export function SceneEditorDialog({
  open,
  worldId,
  sceneId,
  scene,
  sceneTargets,
  onOpenChange,
  onSave,
}: {
  open: boolean
  worldId: string
  sceneId: string
  scene: Record<string, unknown>
  sceneTargets: SceneEditorTargets
  onOpenChange: (open: boolean) => void
  onSave: (scene: Record<string, unknown>) => Promise<void>
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const onSaveRef = useRef(onSave)

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  const editorBaseUrl = sceneEditorBaseUrl(import.meta.env)
  const editorOrigin = new URL(editorBaseUrl).origin
  const editorUrl = `${editorBaseUrl}/scene-editor?parentOrigin=${encodeURIComponent(window.location.origin)}`

  useEffect(() => {
    if (!open) return

    const handleMessage = async (event: MessageEvent) => {
      if (
        event.source !== iframeRef.current?.contentWindow ||
        event.origin !== editorOrigin
      ) {
        return
      }
      if (event.data?.type === 'SCENE_EDITOR_READY') {
        iframeRef.current?.contentWindow?.postMessage(
          {
            type: 'LOAD_SCENE',
            payload: { worldId, sceneId, scene, sceneTargets },
          },
          editorOrigin
        )
        return
      }
      if (event.data?.type !== 'SCENE_SAVE_REQUEST') return

      const targetWindow = event.source as Window
      const requestId = event.data.requestId
      const payload = event.data.payload
      const respond = (result: { ok: boolean; error?: string }) => {
        targetWindow.postMessage(
          { type: 'SCENE_SAVE_RESULT', requestId, ...result },
          editorOrigin
        )
      }
      if (
        typeof requestId !== 'string' ||
        payload?.worldId !== worldId ||
        payload?.sceneId !== sceneId ||
        !payload.scene ||
        typeof payload.scene !== 'object'
      ) {
        respond({ ok: false, error: 'Invalid scene save payload' })
        return
      }
      try {
        await onSaveRef.current(payload.scene as Record<string, unknown>)
        respond({ ok: true })
      } catch (error) {
        respond({
          ok: false,
          error: error instanceof Error ? error.message : 'Scene save failed',
        })
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [editorOrigin, open, scene, sceneId, sceneTargets, worldId])

  if (!open) return null
  return (
    <div className='fixed inset-0 z-50 bg-background'>
      <div className='flex h-12 items-center justify-between border-b px-4'>
        <h2 className='font-semibold'>Gaussian scene editor · {sceneId}</h2>
        <Button variant='ghost' size='icon' onClick={() => onOpenChange(false)}>
          <X className='size-5' />
        </Button>
      </div>
      <iframe
        ref={iframeRef}
        title={`Edit ${sceneId}`}
        src={editorUrl}
        className='h-[calc(100vh-3rem)] w-full border-0'
        allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope'
      />
    </div>
  )
}
