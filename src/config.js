export const DEFAULTS = Object.freeze({
  windowLimit: 5,
  windowMinutes: 30,
  dailyLimit: 100,
  hourlyAttempts: 10000,
  burstLimit: 20,
  maxConnections: 16,
  timeoutMs: 10000,
  maxTextBytes: 16384,
  maxMessages: 10000,
  maxDatabaseMiB: 256,
  dhtPort: 49737,
  httpPort: 8787
})

const bounds = {
  windowLimit: [1, 100000], windowMinutes: [1, 1440], dailyLimit: [1, 1000000],
  hourlyAttempts: [1, 1000000], burstLimit: [1, 1000], maxConnections: [1, 128], timeoutMs: [1000, 60000],
  maxTextBytes: [1, 65536], maxMessages: [1, 1000000], maxDatabaseMiB: [1, 4096], dhtPort: [1024, 65535], httpPort: [0, 65535]
}

export function config(overrides = {}) {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) throw new Error('Invalid configuration.')
  for (const key of Object.keys(overrides)) if (!Object.hasOwn(DEFAULTS, key)) throw new Error(`Unknown configuration: ${key}`)
  const result = { ...DEFAULTS, ...overrides }
  for (const [key, [min, max]] of Object.entries(bounds)) {
    if (!Number.isSafeInteger(result[key]) || result[key] < min || result[key] > max) throw new Error(`Invalid ${key}: expected an integer from ${min} to ${max}.`)
  }
  return Object.freeze(result)
}
