const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

/** Shrinks a photo on the device until it is under maxBytes. */
export async function compressImage(file: Blob, options: { maxSide: number; maxBytes: number }): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    for (let side = options.maxSide; side >= 64; side = Math.round(side * 0.75)) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas is not available')
      // JPEG has no transparency, so transparent areas become white.
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      for (const quality of [0.85, 0.7, 0.55]) {
        let blob = await toBlob(canvas, 'image/webp', quality)
        // Safari cannot write WebP and returns PNG instead.
        if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality)
        if (blob && blob.size <= options.maxBytes) return blob
      }
    }
  } finally {
    bitmap.close()
  }
  throw new Error('The image could not be made small enough')
}
