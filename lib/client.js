window.__ModuleLoader__.load({
  id: "dsh-answer-start-plugin",
  factory: (require) => {
    const React = require("react")
    const module = { exports: {} }
    const exports = module.exports
    const inject = ['slots']
    
    function apply(ctx) {
      const slots = ctx.slots
    
      const buttonStyle = {
        width: '28px',
        height: '28px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 0,
        border: 0,
        borderRadius: '999px',
        background: 'transparent',
        color: 'var(--dsw-alias-label-tertiary)',
        cursor: 'pointer',
        font: '600 17px/1 var(--ds-font-family-sans, sans-serif)',
      }
    
      function findScrollport(element) {
        let candidate = element.parentElement
        while (candidate !== null && candidate.scrollHeight <= candidate.clientHeight + 1) candidate = candidate.parentElement
        return candidate
      }
    
      function resolveAnswer(button) {
        const tail = button.closest('[data-chat-anchor-key]')
        if (tail === null) return null
        const scrollport = findScrollport(tail)
        if (scrollport === null) return null
        const rows = scrollport.querySelectorAll('[data-chat-anchor-key]')
        let tailIndex = -1
        for (let index = 0; index < rows.length; index += 1) if (rows[index] === tail) tailIndex = index
        if (tailIndex < 0) return null
    
        let userIndex = -1
        for (let index = tailIndex - 1; index >= 0; index -= 1) {
          if (rows[index].getAttribute('data-chat-flow-kind') === 'user') { userIndex = index; break }
        }
        let targetIndex = -1
        for (let index = userIndex + 1; index < tailIndex; index += 1) {
          if (rows[index].getAttribute('data-chat-flow-kind') === 'assistant-step') { targetIndex = index; break }
        }
        if (targetIndex < 0) {
          for (let index = userIndex + 1; index < tailIndex; index += 1) {
            if (rows[index].getAttribute('data-chat-flow-kind') !== 'context') { targetIndex = index; break }
          }
        }
        if (targetIndex < 0) targetIndex = tailIndex
        return { target: rows[targetIndex], scrollport }
      }
    
      function moveToAnswer(button) {
        const resolved = resolveAnswer(button)
        if (resolved === null) return
        const nextTop = resolved.scrollport.scrollTop
          + resolved.target.getBoundingClientRect().top
          - resolved.scrollport.getBoundingClientRect().top
          - 16
        resolved.scrollport.scrollTo({ top: nextTop, behavior: 'smooth' })
      }
    
      ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
        { name: 'conversation.chat.assistant-actions', id: 'answer-start', order: 30, label: '回到回答开头' },
        () => React.createElement('button', {
          type: 'button',
          title: '回到回答开头',
          'aria-label': '回到回答开头',
          style: buttonStyle,
          onClick(event) { moveToAnswer(event.currentTarget) },
        }, '↑'),
      )))
    }
    
    exports.inject = inject
    exports.apply = apply
    return module.exports
  }
})
