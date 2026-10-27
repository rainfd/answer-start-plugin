window.__ModuleLoader__.load({
  id: "dsh-answer-start-plugin",
  factory: (require) => {
    const React = require("react")
    const module = { exports: {} }
    const exports = module.exports
    const inject = ['slots', 'sessions', 'uiConversation']
    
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
    
      // The rerun glyph is smaller than the arrow, so it keeps its own size.
      const rerunStyle = { ...buttonStyle, font: '600 15px/1 var(--ds-font-family-sans, sans-serif)' }
    
      // Sent when the Turn already delivered a partial answer that the Host kept in
      // model history. Replaying the original prompt would duplicate the request
      // and discard that prefix, so this asks for the remainder instead.
      const CONTINUE_PROMPT = '继续'
    
      // A completed Turn already renders the standard action row (copy / branch /
      // this plugin's arrow). A Turn that closed without a durable assistant
      // message — interrupted, cancelled, or failed — renders no such row, so the
      // rerun control brings a look-alike row of its own into the Turn tail.
      const tailRowStyle = {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        height: '28px',
        marginTop: '4px',
        marginLeft: '-6px',
      }
    
      function notify(message) {
        if (typeof document === 'undefined') return
        const toast = document.createElement('div')
        toast.textContent = message
        toast.style.cssText = [
          'position:fixed',
          'left:50%',
          'bottom:96px',
          'transform:translateX(-50%)',
          'max-width:60vw',
          'padding:8px 14px',
          'border-radius:8px',
          'background:var(--dsw-alias-bg-overlay,rgba(32,32,36,0.92))',
          'color:var(--dsw-alias-label-primary,#fff)',
          'font:13px/1.4 var(--ds-font-family-sans,sans-serif)',
          'z-index:2147483000',
          'pointer-events:none',
          'opacity:0',
          'transition:opacity 120ms ease',
        ].join(';')
        document.body.appendChild(toast)
        requestAnimationFrame(() => { toast.style.opacity = '1' })
        setTimeout(() => {
          toast.style.opacity = '0'
          setTimeout(() => { toast.remove() }, 220)
        }, 2600)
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
    
      function chatTargetOf(sessionId) {
        const binding = ctx.sessions.binding(sessionId)
        if (binding === undefined) return null
        return ctx.uiConversation.binding(binding).target('chat')
      }
    
      /**
       * Whether this Turn already produced model-visible assistant text. The Host
       * finalizes a cancelled stream's delivered prefix as an `interrupted`
       * assistant message, and that prefix stays in the model's history, so
       * re-sending the prompt would duplicate the request instead of continuing it.
       */
      function turnProducedAnswer(snapshot, turn) {
        if (snapshot === undefined) return false
        for (const key of snapshot.locations.getTurn(turn)) {
          const node = snapshot.nodes.get(key)
          if (node === undefined || node.kind !== 'assistant-step') continue
          const blocks = node.data?.blocks ?? []
          if (blocks.some(block => block.kind === 'text' && block.text.trim() !== '')) return true
        }
        return false
      }
    
      /** The text one Turn was opened with: its first human message. */
      function turnText(snapshot, turn) {
        if (snapshot === undefined) return null
        for (const key of snapshot.locations.getTurn(turn)) {
          const node = snapshot.nodes.get(key)
          if (node === undefined || (node.kind !== 'user' && node.kind !== 'steering')) continue
          const parts = []
          // Chat node payloads live under `data` (see chatNode() in ui-chat).
          for (const block of node.data?.content ?? []) {
            const text = block !== null && typeof block === 'object'
              && (block.kind === 'text' || block.type === 'text')
              && typeof block.text === 'string'
              ? block.text
              : null
            if (text !== null) parts.push(text)
          }
          const joined = parts.join('\n').trim()
          if (joined !== '') return joined
        }
        return null
      }
    
      /**
       * Continue an interrupted Turn instead of replaying it. Two cases exist, and
       * they need opposite treatment:
       *
       * - The Host finalized a delivered prefix as an `interrupted` assistant
       *   message, and that prefix stays in model-visible history. Re-sending the
       *   prompt would ask the model the same question twice and throw away what it
       *   already wrote, so the click instead queues a short "keep going" turn.
       * - Nothing was delivered (a 429 before the first token, an exhausted
       *   balance, a dead connection): there is no history to continue from, so the
       *   Turn's own opening text is re-sent.
       *
       * Re-running the newest Turn cancels its still-attached execution first,
       * because the click means "execute this again", not "append behind it".
       */
      async function rerunTurn(sessionId, turn) {
        const target = chatTargetOf(sessionId)
        const snapshot = target === null ? undefined : target.getSnapshot()
        const resuming = snapshot !== undefined && turnProducedAnswer(snapshot, turn)
        const text = resuming
          ? CONTINUE_PROMPT
          : snapshot === undefined ? null : turnText(snapshot, turn)
        if (text === null) {
          notify('找不到这一轮的用户输入，无法重新执行')
          return
        }
        const newest = snapshot.timeline.turnOrder[snapshot.timeline.turnOrder.length - 1] === turn
        try {
          await ctx.sessions.using(sessionId, { source: 'answer-rerun' }, async (reference) => {
            const session = reference.binding.session
            const state = session.getSnapshot()
            if (state.openState !== 'open') throw new Error(`会话未就绪（${state.openState}），请稍后重试`)
            if (state.running && newest) {
              const cancelled = await session.cancel()
              if (!cancelled.ok) throw new Error(`停止当前执行失败：${cancelled.error.code}: ${cancelled.error.message}`)
            }
            // Registering the local echo before the RPC is what makes the click
            // visible immediately, and what retires a rejected send instead of
            // leaving a phantom turn behind.
            const submission = session.beginSubmission({ mode: 'queue', text, attachments: [] })
            let result
            try {
              result = await session.prompt([{ type: 'text', text }], 'queue', undefined, submission.requestId)
            } catch (error) {
              submission.abandon()
              throw error
            }
            if (!result.ok) throw new Error(`重新执行失败：${result.error.code}: ${result.error.message}`)
          })
        } catch (error) {
          notify(error instanceof Error ? error.message : String(error))
        }
      }
    
      function rerunFromButton(button, sessionId) {
        const row = button.closest('[data-turn-tail]')
        const turn = row === null ? Number.NaN : Number(row.getAttribute('data-turn-tail'))
        if (!Number.isSafeInteger(turn) || turn < 0) {
          notify('定位不到这一轮对话，无法重新执行')
          return
        }
        void rerunTurn(sessionId, turn)
      }
    
      const arrowGlyph = () => React.createElement('button', {
        type: 'button',
        title: '回到回答开头',
        'aria-label': '回到回答开头',
        style: buttonStyle,
        onClick(event) { moveToAnswer(event.currentTarget) },
      }, '↑')
    
      const rerunGlyph = sessionId => React.createElement('button', {
        type: 'button',
        title: '继续这一轮（已输出则接着写，未输出则重发原输入）',
        'aria-label': '重新执行这一轮',
        style: rerunStyle,
        onClick(event) { rerunFromButton(event.currentTarget, sessionId) },
      }, '↻')
    
      const AssistantRerun = (props) => rerunGlyph(props.sessionId)
    
      /** Whether this Turn already renders the standard action row that hosts the arrow. */
      function hasActionsRow(turn) {
        const closing = turn?.data?.get('turn-tail')?.closing
        return closing !== null && closing !== undefined && closing.finalNode?.messageId !== undefined
      }
    
      // Interruption-frozen Turns carry no durable assistant message, so the
      // assistant-actions slot never renders for them and the arrow is missing
      // too. This tail entry then supplies the whole 28px action row itself, so
      // both controls stay together exactly as they are on a completed Turn.
      const TurnTailRerun = (props) => {
        if (hasActionsRow(props.turn) || typeof props.sessionId !== 'string') return null
        return React.createElement('div', { style: tailRowStyle },
          arrowGlyph(), rerunGlyph(props.sessionId))
      }
    
      ctx.effect(() => slots.inject('conversation.chat.turnTail', () => slots.register(
        { name: 'conversation.chat.turnTail', id: 'answer-rerun', order: 40, label: '重新执行这一轮' },
        TurnTailRerun,
      )))
    
      ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
        { name: 'conversation.chat.assistant-actions', id: 'answer-start', order: 30, label: '回到回答开头' },
        arrowGlyph,
      )))
    
      ctx.effect(() => slots.inject('conversation.chat.assistant-actions', () => slots.register(
        { name: 'conversation.chat.assistant-actions', id: 'answer-rerun', order: 40, label: '重新执行这一轮' },
        AssistantRerun,
      )))
    }
    
    exports.inject = inject
    exports.apply = apply
    return module.exports
  }
})
