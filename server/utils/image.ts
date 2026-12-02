// Detect allowed raster formats from bytes, never from client-provided MIME or filename.
export function imageType(data: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (data.length < 24) return null
  if (data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && data.toString('ascii', 12, 16) === 'IHDR') {
    const width = data.readUInt32BE(16), height = data.readUInt32BE(20)
    return width > 0 && height > 0 && width * height <= 16000000 ? 'png' : null
  }
  if (data[0] === 255 && data[1] === 216 && data[2] === 255 && data[data.length - 2] === 255 && data[data.length - 1] === 217) return 'jpg'
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' && ['VP8 ', 'VP8L', 'VP8X'].includes(data.toString('ascii', 12, 16)) && data.readUInt32LE(4) + 8 === data.length) return 'webp'
  return null
}
