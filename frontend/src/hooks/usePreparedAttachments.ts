"use client"

import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react"
import { getPresignedUrl, prepareUploads } from "@/lib/api"
import { filesToAttached } from "@/lib/attachFiles"
import { isSupportedFile, isWithinSizeLimit } from "@/lib/fileUtils"
import type { AttachedFile } from "@/types/file"

export type AttachmentPrepareStatus =
  | "local_selected"
  | "uploading_s3"
  | "preparing_index"
  | "ready"
  | "failed"

export interface PreparedAttachment extends AttachedFile {
  prepareStatus?: AttachmentPrepareStatus
  prepareError?: string
  s3_key?: string
  s3_bucket?: string
  upload_id?: string
  bundle_id?: string
  file_search_file_id?: string
}

interface UsePreparedAttachmentsOptions {
  sessionId?: string | null
  enabled?: boolean
}

interface UsePreparedAttachmentsResult {
  attachments: PreparedAttachment[]
  setAttachments: Dispatch<SetStateAction<PreparedAttachment[]>>
  addFiles: (files: File[]) => Promise<void>
  removeAttachment: (id: string) => void
  retryAttachment: (id: string) => Promise<void>
  clearAttachments: () => void
  isPreparing: boolean
  hasFailed: boolean
  canSend: boolean
  preparedUploadIds: string[]
  preparedBundleId: string | null
}

const PREPARE_UPLOADS_ENABLED =
  String(process.env.NEXT_PUBLIC_PREPARE_UPLOADS || "").trim().toLowerCase() === "true"

function generateLocalBundleId(): string {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }
  return `bundle_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function usePreparedAttachments({ sessionId, enabled }: UsePreparedAttachmentsOptions = {}): UsePreparedAttachmentsResult {
  const [attachments, setAttachments] = useState<PreparedAttachment[]>([])
  const [bundleId, setBundleId] = useState<string | null>(null)

  const prepEnabled = enabled ?? PREPARE_UPLOADS_ENABLED

  const updateAttachment = useCallback((
    id: string,
    patch: Partial<PreparedAttachment>,
    fallback?: PreparedAttachment,
  ) => {
    setAttachments((prev) => {
      let found = false
      const next = prev.map((item) => {
        if (item.id !== id) return item
        found = true
        return { ...item, ...patch }
      })
      if (found || !fallback) return next
      return [...next, { ...fallback, ...patch }]
    })
  }, [])

  const prepareAttachment = useCallback(
    async (attachment: PreparedAttachment, bundleOverride?: string | null) => {
      if (!prepEnabled) return

      try {
        updateAttachment(attachment.id, { prepareStatus: "uploading_s3", prepareError: undefined }, attachment)

        const sourceBlob =
          attachment.file || (attachment.url ? await fetch(attachment.url).then((resp) => resp.blob()) : null)
        if (!sourceBlob) {
          throw new Error("Missing file data")
        }

        const fileType = attachment.type || sourceBlob.type || "application/octet-stream"
        const sizeBytes = Number(attachment.size || sourceBlob.size || 0)
        if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
          throw new Error("Missing file size")
        }

        const { upload_url, s3_key, s3_bucket } = await getPresignedUrl(attachment.name, fileType, sizeBytes)
        const uploadResp = await fetch(upload_url, {
          method: "PUT",
          body: sourceBlob,
          headers: { "Content-Type": fileType },
        })
        if (!uploadResp.ok) {
          throw new Error(`Upload failed (${uploadResp.status})`)
        }

        updateAttachment(attachment.id, {
          prepareStatus: "preparing_index",
          s3_key,
          s3_bucket,
        }, attachment)

        const effectiveBundleId = sessionId
          ? undefined
          : (bundleOverride || attachment.bundle_id || bundleId || undefined)

        const prepResult = await prepareUploads(
          [
            {
              name: attachment.name,
              type: fileType,
              s3_key,
              s3_bucket,
              size_bytes: sizeBytes,
            },
          ],
          {
            sessionId: sessionId || undefined,
            bundleId: effectiveBundleId,
          },
        )

        if (!sessionId && prepResult.bundleId) {
          setBundleId(prepResult.bundleId)
        }
        const resolvedBundleId = prepResult.bundleId || effectiveBundleId || undefined

        const prepared = prepResult.preparedUploads[0]
        if (!prepared || prepared.status !== "ready") {
          const message = prepared?.index_error || "Attachment preparation failed"
          updateAttachment(attachment.id, {
            prepareStatus: "failed",
            prepareError: message,
            s3_key,
            s3_bucket,
            upload_id: prepared?.upload_id,
          }, attachment)
          return
        }

        updateAttachment(attachment.id, {
          type: fileType,
          size: sizeBytes,
          prepareStatus: "ready",
          prepareError: undefined,
          s3_key,
          s3_bucket,
          upload_id: prepared.upload_id,
          bundle_id: resolvedBundleId,
          file_search_file_id: prepared.file_search_file_id,
        }, attachment)
      } catch (error) {
        updateAttachment(attachment.id, {
          prepareStatus: "failed",
          prepareError: error instanceof Error ? error.message : "Attachment preparation failed",
        }, attachment)
      }
    },
    [prepEnabled, updateAttachment, sessionId, bundleId],
  )

  const addFiles = useCallback(
    async (files: File[]) => {
      const valid = files.filter((file) => isSupportedFile(file) && isWithinSizeLimit(file))
      if (!valid.length) return

      const attached = await filesToAttached(valid)
      if (!attached.length) return

      const prepared = attached.map((item) => ({
        ...item,
        prepareStatus: prepEnabled ? ("local_selected" as const) : undefined,
        prepareError: undefined,
      }))
      setAttachments((prev) => [...prev, ...prepared])

      let preparedBundleId: string | null = null
      if (prepEnabled && !sessionId) {
        preparedBundleId = bundleId || generateLocalBundleId()
        if (preparedBundleId !== bundleId) {
          setBundleId(preparedBundleId)
        }
      }

      if (prepEnabled) {
        await Promise.all(prepared.map((item) => prepareAttachment(item, preparedBundleId)))
      }
    },
    [prepEnabled, prepareAttachment, sessionId, bundleId],
  )

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const next = prev.filter((item) => item.id !== id)
      if (!sessionId && next.length === 0) {
        setBundleId(null)
      }
      return next
    })
  }, [sessionId])

  const retryAttachment = useCallback(
    async (id: string) => {
      const target = attachments.find((item) => item.id === id)
      if (!target) return
      let retryBundleId: string | null = null
      if (!sessionId) {
        retryBundleId = target.bundle_id || bundleId || generateLocalBundleId()
        if (retryBundleId !== bundleId) {
          setBundleId(retryBundleId)
        }
      }
      await prepareAttachment(target, retryBundleId)
    },
    [attachments, prepareAttachment, sessionId, bundleId],
  )

  const clearAttachments = useCallback(() => {
    setAttachments([])
    if (!sessionId) setBundleId(null)
  }, [sessionId])

  const isPreparing = useMemo(
    () =>
      prepEnabled &&
      attachments.some((item) => {
        const status = item.prepareStatus
        return status === "local_selected" || status === "uploading_s3" || status === "preparing_index"
      }),
    [attachments, prepEnabled],
  )

  const hasFailed = useMemo(
    () => prepEnabled && attachments.some((item) => item.prepareStatus === "failed"),
    [attachments, prepEnabled],
  )

  const preparedUploadIds = useMemo(
    () =>
      prepEnabled
        ? attachments
            .filter((item) => item.prepareStatus === "ready" && item.upload_id)
            .map((item) => String(item.upload_id))
        : [],
    [attachments, prepEnabled],
  )

  const preparedBundleId = prepEnabled ? bundleId : null

  return {
    attachments,
    setAttachments,
    addFiles,
    removeAttachment,
    retryAttachment,
    clearAttachments,
    isPreparing,
    hasFailed,
    canSend: !isPreparing && !hasFailed,
    preparedUploadIds,
    preparedBundleId,
  }
}
