/**
 * Real key presses through the Chrome DevTools Protocol (Electron/Chrome). Cypress's own `.type()`
 * and `.trigger()` send synthetic events, which do not move focus or drive native popovers.
 */
const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  End: { code: 'End', keyCode: 35 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
}

export function pressKey(key: keyof typeof KEYS) {
  const { code, keyCode, text, key: value = key } = KEYS[key] as { code: string; keyCode: number; text?: string; key?: string }
  const send = (type: 'keyDown' | 'keyUp') => Cypress.automation('remote:debugger:protocol', {
    command: 'Input.dispatchKeyEvent',
    params: { type, key: value, code, windowsVirtualKeyCode: keyCode, ...(type === 'keyDown' && text ? { text } : {}) },
  })
  cy.log(`press ${key}`)
  cy.then(async () => { await send('keyDown'); await send('keyUp') })
}
