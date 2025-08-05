// ==UserScript==
// @name         Slice Shifter
// @namespace    all neuroglancers
// @version      2.3
// @description  Allows shifting any selected slice(s) by a given amount of pixels in x and y to help dealing with misalignments
// @author       Krzysztof Kruk & Gemini 2.5 Pro
// @match        https://spelunker.cave-explorer.org/
// @match        https://ngl.brain-wire.org/
// @match        https://play.eyewire.ai/
// @grant        GM_addStyle
// @run-at       document-idle
// ==/UserScript==

/* global viewer */

(function() {
  'use strict'

  if (window.top !== window.self) return

  // --- State Variables ---
  let shiftX = 0
  let shiftY = 0
  let targetZ = ''
  let shiftActive = false
  let neuroglancerCanvas = null
  let neuroglancerContainer = null
  let navigationState = null

  // --- UI Creation ---
  const panel = document.createElement('div')
  panel.id = 'slice-shifter-panel'
  panel.innerHTML = `
    <div id="shifter-header">
      <button id="minimize-button" title="Minimize/Restore Panel">_</button>
      <strong>Slice Shifter</strong>
    </div>
    <div id="shifter-body">
      <div>
        <label for="targetZ">Target Z Slice(s):</label>
        <input type="text" id="targetZ" placeholder="e.g., 1500,1501" style="width: 70%;">
        <button id="get-current-z-button" title="Get current Z slice">Get Z</button>
      </div>
      <div>
        <label for="shiftX">Shift X (px):</label>
        <input type="number" id="shiftX" value="0" step="1" min="-100" max="100">
        <input type="range" id="shiftXSlider" min="-100" max="100" value="0" step="1" class="offset-slider">
      </div>
      <div>
        <label for="shiftY">Shift Y (px):</label>
        <input type="number" id="shiftY" value="0" step="1" min="-100" max="100">
        <input type="range" id="shiftYSlider" min="-100" max="100" value="0" step="1" class="offset-slider">
      </div>
      <button id="resetShifter">Reset</button>
      <div id="shifter-status">Status: Inactive</div>
    </div>
  `
  document.body.appendChild(panel)

  // --- UI Styling ---
  GM_addStyle(`
    #slice-shifter-panel {
      position: fixed;
      top: 100px;
      right: 20px;
      background-color: rgba(40, 40, 40, 0.9);
      border: 1px solid #888;
      border-radius: 5px;
      padding: 10px;
      color: #eee;
      font-family: sans-serif;
      font-size: 12px;
      z-index: 9999;
      width: 220px;
    }
    #shifter-header {
      cursor: move;
      padding-bottom: 5px;
      border-bottom: 1px solid #555;
      margin-bottom: 5px;
      text-align: center;
    }
    #shifter-body {
      display: block;
    }
    #slice-shifter-panel input[type=number] {
      width: 60px;
    }
    #slice-shifter-panel input {
      background-color: #333;
      color: #ddd;
      border: 1px solid #666;
      margin-top: 2px;
      margin-bottom: 5px;
    }
    #shifter-status {
      margin-top: 5px;
      font-style: italic;
      color: #aaa;
    }
    #get-current-z-button {
      padding: 1px 5px;
      margin-left: 4px;
      vertical-align: baseline;
      background: #555;
      border: 1px solid #888;
      color: #ddd;
      cursor: pointer;
    }
    #minimize-button {
      float: left;
      background: none;
      border: none;
      color: #aaa;
      font-weight: bold;
      cursor: pointer;
      padding: 0 5px;
      margin-top: -2px;
    }
    .offset-slider {
      width: 95%;
      margin-top: -2px;
      cursor: ew-resize;
    }
  `)

  // --- Draggable Panel Logic ---
  const header = document.getElementById('shifter-header')
  let isDragging = false
  let offsetX = 0
  let offsetY = 0
  header.addEventListener('mousedown', (e) => {
    // Only start dragging if the click is on the header itself, not the minimize button
    if (e.target.id === 'minimize-button') return
    isDragging = true
    offsetX = e.clientX - panel.offsetLeft
    offsetY = e.clientY - panel.offsetTop
    document.body.style.userSelect = 'none'
  })
  document.addEventListener('mousemove', (e) => {
    if (isDragging) {
      panel.style.left = `${e.clientX - offsetX}px`
      panel.style.top = `${e.clientY - offsetY}px`
    }
  })
  document.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false
      document.body.style.userSelect = ''
      try {
        localStorage.setItem('kk-slice-shifter-panel-position', JSON.stringify({
          top: panel.style.top,
          left: panel.style.left
        }))
      } catch (err) {
        console.error("Slice Shifter: Could not save panel position.", err)
      }
    }
  })

  // --- Get UI Element References ---
  const targetZInput = document.getElementById('targetZ')
  const shiftXInput = document.getElementById('shiftX')
  const shiftYInput = document.getElementById('shiftY')
  const statusDiv = document.getElementById('shifter-status')
  const shiftXSlider = document.getElementById('shiftXSlider')
  const shiftYSlider = document.getElementById('shiftYSlider')
  const minimizeButton = document.getElementById('minimize-button')
  const shifterBody = document.getElementById('shifter-body')

  // --- UI Event Listeners ---
  targetZInput.addEventListener('input', () => {
    targetZ = targetZInput.value.trim()
    checkForUpdate()
  })

  shiftXInput.addEventListener('input', () => {
    const value = parseInt(shiftXInput.value, 10) || 0
    shiftX = value
    shiftXSlider.value = value
    checkForUpdate()
  })
  shiftXSlider.addEventListener('input', () => {
    const value = parseInt(shiftXSlider.value, 10) || 0
    shiftX = value
    shiftXInput.value = value
    checkForUpdate()
  })

  shiftYInput.addEventListener('input', () => {
    const value = parseInt(shiftYInput.value, 10) || 0
    shiftY = value
    shiftYSlider.value = value
    checkForUpdate()
  })
  shiftYSlider.addEventListener('input', () => {
    const value = parseInt(shiftYSlider.value, 10) || 0
    shiftY = value
    shiftYInput.value = value
    checkForUpdate()
  })

  document.getElementById('resetShifter').addEventListener('click', () => {
    targetZInput.value = ''
    shiftXInput.value = '0'
    shiftYInput.value = '0'
    shiftXSlider.value = '0'
    shiftYSlider.value = '0'
    targetZ = ''
    shiftX = 0
    shiftY = 0
    checkForUpdate()
  })

  minimizeButton.addEventListener('click', () => {
    const isMinimized = shifterBody.style.display === 'none'
    if (isMinimized) {
      // Restore
      shifterBody.style.display = 'block'
      minimizeButton.textContent = '_'
      localStorage.setItem('kk-slice-shifter-panel-state', 'restored')
    } else {
      // Minimize
      shifterBody.style.display = 'none'
      minimizeButton.textContent = '+'
      localStorage.setItem('kk-slice-shifter-panel-state', 'minimized')
    }
  })

  // --- Core Logic ---
  function checkForUpdate() {
    if (!navigationState) {
      statusDiv.textContent = 'Status: Waiting for Viewer...'
      return
    }
    if (!neuroglancerCanvas || !document.body.contains(neuroglancerCanvas)) {
      neuroglancerCanvas = document.querySelector('#neuroglancer-container canvas')
    }

    const currentZ = Math.floor(navigationState.coordinates_[2])
    const targetZArray = targetZ.split(',').map(z => parseInt(z.trim(), 10))
    const shouldBeActive = targetZ && targetZArray.includes(currentZ) && (shiftX !== 0 || shiftY !== 0)

    if (shouldBeActive) {
      if (neuroglancerCanvas) {
        neuroglancerCanvas.style.transform = `translate(${shiftX}px, ${shiftY}px)`
      }
      shiftActive = true
      statusDiv.textContent = `Status: ACTIVE on Z=${currentZ}`
      statusDiv.style.color = '#7CFC00'
    } else {
      if (neuroglancerCanvas) {
        neuroglancerCanvas.style.transform = 'none'
      }
      shiftActive = false
      statusDiv.textContent = 'Status: Inactive'
      statusDiv.style.color = '#aaa'
    }

    if (typeof viewer !== 'undefined' && viewer.display) {
      viewer.display.scheduleRedraw()
    }
  }

  function eventInterceptor(event) {
    if (event.isSynthetic || !shiftActive) return

    event.stopImmediatePropagation()

    let eventConstructor = MouseEvent
    if (typeof(PointerEvent) !== 'undefined' && event instanceof PointerEvent) {
      eventConstructor = PointerEvent
    } else if (typeof(WheelEvent) !== 'undefined' && event instanceof WheelEvent) {
      eventConstructor = WheelEvent
    }

    const newEventProps = {
      bubbles: true, cancelable: true, clientX: event.clientX - shiftX, clientY: event.clientY - shiftY,
      button: event.button, buttons: event.buttons, ctrlKey: event.ctrlKey, altKey: event.altKey,
      shiftKey: event.shiftKey, metaKey: event.metaKey, pointerId: event.pointerId,
      pointerType: event.pointerType, isPrimary: event.isPrimary
    }

    if (eventConstructor === WheelEvent) {
      newEventProps.deltaX = event.deltaX
      newEventProps.deltaY = event.deltaY
      newEventProps.deltaZ = event.deltaZ
      newEventProps.deltaMode = event.deltaMode
    }

    const newEvent = new eventConstructor(event.type, newEventProps)
    newEvent.isSynthetic = true
    event.target.dispatchEvent(newEvent)
  }

  // --- Initialization ---
  function initialize() {
    // Restore panel position from localStorage
    try {
      const savedPosition = localStorage.getItem('kk-slice-shifter-panel-position')
      if (savedPosition) {
        const pos = JSON.parse(savedPosition)
        if (pos.top) panel.style.top = pos.top
        if (pos.left) panel.style.left = pos.left
      }
    } catch (err) {
        console.error("Slice Shifter: Could not restore panel position.", err)
    }

    // Restore panel state (minimized/restored) from localStorage
    const savedState = localStorage.getItem('kk-slice-shifter-panel-state')
    if (savedState === 'minimized') {
      shifterBody.style.display = 'none'
      minimizeButton.textContent = '+'
    }

    // Find main container and attach event listeners
    neuroglancerContainer = document.getElementById('neuroglancer-container')
    if (!neuroglancerContainer) {
      setTimeout(initialize, 500)
      return
    }

    const eventsToHijack = ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'pointerdown', 'pointerup']
    eventsToHijack.forEach(eventType => {
      neuroglancerContainer.addEventListener(eventType, eventInterceptor, { capture: true })
    })

    const getCurrentZButton = document.getElementById('get-current-z-button')
    getCurrentZButton.addEventListener('click', () => {
      if (!navigationState) return
      const currentZ = Math.floor(navigationState.coordinates_[2])
      const existingValue = targetZInput.value.trim()
      if (existingValue === '') {
        targetZInput.value = currentZ
      } else {
        const existingZArray = existingValue.split(',').map(z => parseInt(z.trim(), 10))
        if (!existingZArray.includes(currentZ)) {
          targetZInput.value = existingValue + ',' + currentZ
        }
      }
      targetZInput.dispatchEvent(new Event('input', { bubbles: true }))
    })

    // Find the viewer and navigation state
    const viewerReadyInterval = setInterval(() => {
      if (typeof viewer !== 'undefined' && viewer.state && viewer.state.children instanceof Map) {
        const navEntry = Array.from(viewer.state.children).find(([key]) => key === 'position')
        if (navEntry) {
          clearInterval(viewerReadyInterval)
          navigationState = navEntry[1]
          navigationState.changed.add(checkForUpdate)
          checkForUpdate()
        }
      }
    }, 500)
  }

  window.addEventListener('load', initialize)

})()
