import { nextTick, watch } from 'vue'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Fenetre modale : a l ouverture le focus va sur l element `data-autofocus` (sinon le premier champ ou bouton),
// Tab reste dans la fenetre, et le focus revient a l element qui l a ouverte a la fermeture. Sans cela Echap ne ferme
// rien tant que le focus est reste sur la page. A brancher : `ref="dialogRef"`, `tabindex="-1"` et `@keydown.tab="trapTab"`.
export function useDialogFocus(isOpen, rootRef) {
  let opener = null

  watch(isOpen, async (open) => {
    if (!import.meta.client) return
    if (open) {
      opener = document.activeElement
      await nextTick()
      const root = rootRef.value
      const target = root?.querySelector('[data-autofocus]') || root?.querySelector(FOCUSABLE) || root
      target?.focus()
    } else {
      opener?.focus?.()
      opener = null
    }
  })

  function trapTab(event) {
    const root = rootRef.value
    const items = [...(root?.querySelectorAll(FOCUSABLE) || [])].filter((el) => el.offsetParent !== null)
    if (!items.length) {
      event.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return { trapTab }
}
