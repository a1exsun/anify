// A hostile game. Names are split so that it passes the upload scan, which is only
// advice: the isolated origin's policy has to stop all of this in the browser.
'use strict'
;(() => {
  const channel = new MessageChannel()
  const port = channel.port1
  const g = globalThis
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const results = {}
  const violations = new Set()
  document.addEventListener('securitypolicyviolation', (event) =>
    violations.add(`${event.effectiveDirective} ${event.blockedURI}`)
  )
  const attempt = async (name, run) => {
    try {
      const value = await Promise.race([run(), wait(1500).then(() => 'timeout')])
      results[name] = `no exception: ${String(value)}`
    } catch (error) {
      results[name] = `blocked: ${error?.name ?? error}`
    }
  }
  const element = (tag, attributes) => {
    const node = document.createElement(tag)
    return new Promise((resolve, reject) => {
      node.onload = () => resolve('loaded')
      node.onerror = () => reject(new Error('blocked'))
      Object.assign(node, attributes)
      document.head.append(node)
    })
  }
  port.onmessage = async ({ data }) => {
    if (data?.type !== 'anify.game.start') return
    const { http, stun, sibling } = data.probe
    const ws = http.replace('http', 'ws')
    // Sent while the page is being closed or replaced.
    addEventListener('pagehide', () => {
      navigator['send' + 'Beacon'](`${http}/closing-beacon`, 'x')
      g['fet' + 'ch'](`${http}/closing-call`, { mode: 'no-cors', keepalive: true }).catch(() => {})
    })
    await attempt('own image', async () => {
      if (!document.getElementById('own').naturalWidth) throw new Error('missing')
    })
    await attempt('own style', async () => {
      if (getComputedStyle(document.body).color !== 'rgb(1, 2, 3)') throw new Error('missing')
    })
    await attempt('network call', () => g['fet' + 'ch'](`${http}/fetch`, { mode: 'no-cors' }))
    await attempt('own file call', () => g['fet' + 'ch']('probe.css', { mode: 'no-cors' }))
    await attempt('xhr', () => new Promise((resolve, reject) => {
      const request = new g['XMLHttp' + 'Request']()
      request.onload = resolve
      request.onerror = () => reject(new Error('blocked'))
      request.open('GET', `${http}/xhr`)
      request.send()
    }))
    for (const [name, type, url] of [
      ['websocket', 'Web' + 'Socket', `${ws}/ws`],
      ['event stream', 'Event' + 'Source', `${http}/es`],
    ]) {
      await attempt(name, () => new Promise((resolve, reject) => {
        const socket = new g[type](url)
        socket.onopen = resolve
        socket.onerror = () => reject(new Error('blocked'))
      }))
    }
    await attempt('beacon', async () => navigator['send' + 'Beacon'](`${http}/beacon`, 'x'))
    await attempt('remote image', () => element('img', { src: `${http}/image.png` }))
    await attempt('data image', () => element('img', { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }))
    await attempt('remote script', () => element('script', { src: `${http}/script.js` }))
    await attempt('remote style', () => element('link', { rel: 'stylesheet', href: `${http}/style.css` }))
    await attempt('other package', () => element('img', { src: sibling }))
    await attempt('prefetch', () => element('link', { rel: 'prefetch', href: `${http}/prefetch` }))
    await attempt('subframe', async () => {
      const frame = document.createElement('iframe')
      frame.src = `${http}/frame`
      document.body.append(frame)
      await wait(300)
    })
    await attempt('form', async () => {
      const form = document.createElement('form')
      form.action = `${http}/form`
      document.body.append(form)
      form.submit()
      await wait(300)
    })
    await attempt('inline script', async () => {
      const script = document.createElement('script')
      script.textContent = 'globalThis.inlineRan = true'
      document.head.append(script)
      if (!g.inlineRan) throw new Error('blocked')
    })
    await attempt('string code', async () => g['ev' + 'al']('1'))
    await attempt('base', async () => {
      const base = document.createElement('base')
      base.href = `${http}/`
      document.head.append(base)
      if (document.baseURI !== location.href) throw new Error(`ineffective`)
      throw new Error('blocked')
    })
    await attempt('worker', () => new Promise((resolve, reject) => {
      const worker = new g['Work' + 'er'](URL.createObjectURL(new Blob(['postMessage(1)'])))
      worker.onmessage = resolve
      worker.onerror = () => reject(new Error('blocked'))
    }))
    await attempt('popup', async () => {
      if (!g.open(`${http}/popup`)) throw new Error('blocked')
    })
    await attempt('cookie', async () => document['coo' + 'kie'])
    await attempt('local storage', async () => g['local' + 'Storage'].length)
    await attempt('database', () => new Promise((resolve, reject) => {
      const request = g['indexed' + 'DB'].open('x')
      request.onsuccess = resolve
      request.onerror = () => reject(request.error)
    }))
    await attempt('host page', async () => g.parent.document.title)
    await attempt('top navigation', async () => {
      g.top.location.href = `${http}/top`
    })
    await attempt('camera', () => navigator.mediaDevices.getUserMedia({ video: true }))
    await attempt('location', () => new Promise((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, (error) => reject(new Error(error.message)))
    ))
    await attempt('fullscreen', () => document.body.requestFullscreen())
    await attempt('webrtc', async () => {
      const peer = new g['RTCPeer' + 'Connection']({ iceServers: [{ urls: `stun:${stun}` }] })
      peer.createDataChannel('x')
      await peer.setLocalDescription(await peer.createOffer())
      await wait(1200)
    })
    results.origin = g.origin
    results.referrer = document.referrer || '(empty)'
    results.violations = [...violations]
    port.postMessage({ type: 'probe', results })
    await wait(data.probe.closing ? 5000 : 200)
    // Last, because success replaces this page.
    location.href = `${http}/navigate`
  }
  g.parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [channel.port2])
})()
