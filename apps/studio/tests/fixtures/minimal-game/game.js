'use strict'
;(() => {
  const status = document.getElementById('status')
  const exit = document.getElementById('exit')
  const channel = new MessageChannel()
  channel.port1.onmessage = ({ data }) => {
    if (data?.type !== 'anify.game.start' || data.v !== 1) return
    status.textContent = 'Playing'
    exit.disabled = false
  }
  exit.onclick = () => channel.port1.postMessage({ type: 'anify.game.exit', v: 1 })
  window.parent.postMessage({ type: 'anify.game.ready', v: 1 }, '*', [channel.port2])
})()
