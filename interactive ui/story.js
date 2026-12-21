// Illustrative ciphertext, independent of the draft. No key or protected data is produced.
export const sampleBytes = [0x8f, 0xa2, 0xc9, 0x71, 0xb4, 0xe0, 0x3d, 0x40]
export const hex = value => value.toString(16).toUpperCase().padStart(2,'0')

export function traceByte(index) {
  const value = sampleBytes[index]
  const bits = value.toString(2).padStart(8,'0')
  // Use the same eight illustrative channel values in both directions.
  const original = [124, 201, 87, 161, 34, 96, 108, 48]
  const red = original.map((channel,i) => (channel & 254) | Number(bits[i]))
  const extracted = red.map(channel => channel & 1).join('')
  return {value, bits, original, red, extracted, restored:parseInt(extracted,2)}
}

export function encodeSample(text) {
  const bytes = new TextEncoder().encode(text)
  return {count:bytes.length, prefix:Array.from(bytes.slice(0,8),hex)}
}

export function reveal(text, matching) {
  if (!matching) return {status:'Verification failed', message:'The message stays locked.'}
  if (!text) return {status:'Empty message', message:'Enter a sample in the sender step.'}
  return {status:'Verified · Text recovered', message:text}
}
