import { localDate } from '@/domain/dates'
import { readReceipt, type Receipt } from '@/domain/receiptText'

/**
 * Reads the text on a photo of a bill, on this device: the photo is not sent anywhere. The files
 * for it are about 7 MB. They are loaded from our own server the first time, and then kept.
 */
export async function readBill(photo: Blob, onProgress: (percent: number) => void): Promise<Receipt> {
  const [{ createWorker }, picture] = await Promise.all([import('tesseract.js'), toGrey(photo)])
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr',
    // The file is compressed all the same, and the library notices that. Android unpacks files ending in .gz when it builds the app.
    gzip: false,
    workerBlobURL: false,
    logger: ({ status, progress }) => { if (status === 'recognizing text') onProgress(Math.round(progress * 100)) },
  })
  try {
    const { data } = await worker.recognize(picture)
    return readReceipt(data.text, localDate())
  } finally {
    await worker.terminate()
  }
}

/** Large enough for small print, and without the colours that only make it harder to read. */
async function toGrey(photo: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(photo)
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height))
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) })
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.filter = 'grayscale(1) contrast(1.2)'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}
