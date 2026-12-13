export const agentOrigin = 'http://127.0.0.1:43187'

// Jedna explicitně spárovaná karta. Po přerušení se sama nepřipojuje.
export async function connectAgent(execute, onDisconnect) {
  if (location.origin !== agentOrigin || window.top !== window) {
    throw new Error('Pro připojení MCP otevřete ' + agentOrigin)
  }

  const controller = new AbortController()
  const headers = { 'X-Kinora-Tab': crypto.randomUUID(), 'Content-Type': 'application/json' }
  const post = (action, data) => fetch('/agent/' + action, {
    method: 'POST', headers, body: JSON.stringify(data), mode: 'same-origin',
    credentials: 'omit', redirect: 'error', keepalive: action === 'end',
    signal: action === 'end' ? AbortSignal.timeout(2000) : controller.signal
  })

  async function disconnect() {
    if (controller.signal.aborted) return
    window.removeEventListener('pagehide', disconnect)
    controller.abort()
    await post('end').catch(() => {})
  }

  async function run(seq, cancelled) {
    // Po probuzení neaktivní karty už mohl požadavek vypršet nebo být zrušen.
    const response = await post('claim', { seq })
    if (response.status === 409) return
    if (!response.ok) throw new Error('Připojení MCP vypršelo.')
    const { name, args, deadline } = await response.json()
    const remaining = deadline - Date.now()
    if (controller.signal.aborted || remaining <= 0) return
    const signal = AbortSignal.any([controller.signal, cancelled, AbortSignal.timeout(remaining)])
    let result
    try {
      signal.throwIfAborted()
      result = { seq, value: await execute(name, args, signal) }
    } catch (error) {
      result = { seq, error: error?.message || 'Operace se nezdařila.' }
    }
    if (!controller.signal.aborted && !(await post('complete', result)).ok) {
      throw new Error('Doručení výsledku MCP se nezdařilo. Ověřte stav rodokmenu.')
    }
  }

  async function listen(stream) {
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    let active
    while (!controller.signal.aborted) {
      const { value, done } = await reader.read()
      if (done) throw new Error('Spojení s klientem MCP skončilo.')
      const lines = (buffer + value).split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        if (!line || controller.signal.aborted) continue
        // Server vydává vždy jeden požadavek. Záporné číslo ruší běžící operaci.
        const seq = Number(line)
        if (active && seq === -active.seq) active.cancel.abort()
        if (seq > 0) {
          active = { seq, cancel: new AbortController() }
          run(seq, active.cancel.signal).catch(failed)
        }
      }
    }
  }

  const response = await post('open')
  if (response.status === 409) throw new Error('Agent už je připojený k jiné kartě.')
  if (!response.ok || response.headers.get('Content-Type') !== 'text/plain') {
    throw new Error('Místní server MCP není dostupný.')
  }
  window.addEventListener('pagehide', disconnect)
  function failed(error) {
    if (controller.signal.aborted) return
    void disconnect()
    onDisconnect(error)
  }
  listen(response.body).catch(failed)
  disconnect.backup = async (treeId,revision) => {
    const response = await post('backup',{treeId,revision})
    if (!response.ok) throw Error('Stav kopie není dostupný.')
    return (await response.json()).state
  }
  return disconnect
}
