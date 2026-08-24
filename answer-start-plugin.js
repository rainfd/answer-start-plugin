return {
  apply(ctx) {
    const slots = ctx.get('slots')
    if (slots === undefined) return

    function findScrollport(element) {
      let candidate = element.parentElement
      while (candidate !== null && candidate.scrollHeight <= candidate.clientHeight + 1) candidate = candidate.parentElement
      return candidate
    }

    function resolveAnswer(button) {
      const tail = button.closest('[data-chat-anchor-key]')
      if (tail === null) return { ok: false }
      const scrollport = findScrollport(tail)
      if (scrollport === null) return { ok: false }
      const rows = scrollport.querySelectorAll('[data-chat-anchor-key]')
      let tailIndex = -1
      for (let index = 0; index < rows.length; index += 1) if (rows[index] === tail) tailIndex = index
      if (tailIndex < 0) return { ok: false }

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
      return { ok: true, target: rows[targetIndex], scrollport }
    }

    function moveToAnswer(button) {
      const resolved = resolveAnswer(button)
      if (!resolved.ok) return
      const targetTop = resolved.target.getBoundingClientRect().top
      const scrollportTop = resolved.scrollport.getBoundingClientRect().top
      const nextTop = resolved.scrollport.scrollTop + targetTop - scrollportTop - 16
      resolved.scrollport.scrollTo({ top: nextTop, behavior: 'smooth' })
    }

    ctx.effect(() => styles.insert(`
      .dsh-answer-start-button { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; font: 600 17px/1 var(--ds-font-family-sans, sans-serif); }
      .dsh-answer-start-button:hover { color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-interactive-bg-hover); }
      .dsh-answer-start-button:focus-visible { outline: 2px solid var(--dsw-alias-label-secondary); outline-offset: 2px; }
    `))

    ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
      { name: 'conversation.chat.assistant-actions', id: 'answer-start', order: 30, label: '回到回答开头' },
      () => React.createElement('button', {
        type: 'button',
        className: 'dsh-answer-start-button',
        title: '回到回答开头',
        'aria-label': '回到回答开头',
        onClick(event) { moveToAnswer(event.currentTarget) },
      }, '↑'),
    )))
  },
}
