export type OnTextExtracted = (text: string, filename: string, charCount: number) => void
export type BeginUpload = () => () => boolean

/** Sends the original file to the server for text extraction. A late result is dropped. */
export async function uploadNotice(
  file: File,
  beginUpload: BeginUpload,
  onTextExtracted: OnTextExtracted,
  onError: (message: string) => void
) {
  const stillCurrent = beginUpload()
  const formData = new FormData()
  formData.append('file', file)
  try {
    const res = await fetch('/api/parse-pdf', { method: 'POST', body: formData })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Failed to parse file')
    if (stillCurrent()) onTextExtracted(data.text, file.name, data.charCount)
  } catch (err: unknown) {
    if (stillCurrent()) onError(err instanceof Error ? err.message : 'Upload failed')
  }
}
