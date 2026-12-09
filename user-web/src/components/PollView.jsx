import { useState } from 'react'
import { postApi } from '../api'
import { Icon } from './Icons'

function timeLeft(iso) {
  const ms = new Date(iso) - Date.now()
  if (ms <= 0) return 'đã kết thúc'
  const h = Math.floor(ms / 3600000)
  if (h >= 24) return `còn ${Math.floor(h / 24)} ngày`
  if (h >= 1) return `còn ${h} giờ`
  return `còn ${Math.max(1, Math.ceil(ms / 60000))} phút`
}

// Khảo sát trong bài: chưa chọn và còn hạn thì bấm một lựa chọn để bình chọn (một lần); ngược lại hiện kết quả
export default function PollView({ post, onUpdated }) {
  const poll = post.poll
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const showResults = poll.closed || poll.my_vote

  async function vote(optionId) {
    setBusy(true)
    setError('')
    try { onUpdated(await postApi.vote(post.id, optionId)) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="poll" role="group" aria-label="Khảo sát">
      {poll.options.map((o) => {
        const pct = poll.total_votes ? Math.round((o.votes * 100) / poll.total_votes) : 0
        return showResults ? (
          <div key={o.id} className={'poll-result' + (poll.my_vote === o.id ? ' mine' : '')}>
            <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
            <span className="poll-label">{o.text}{poll.my_vote === o.id && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
            <span className="poll-pct">{pct}%</span>
          </div>
        ) : (
          <button key={o.id} type="button" className="poll-option" disabled={busy} onClick={() => vote(o.id)}>{o.text}</button>
        )
      })}
      <p className="muted small poll-foot">{poll.total_votes.toLocaleString('vi-VN')} lượt bình chọn · {poll.closed ? 'đã kết thúc' : timeLeft(poll.ends_at)}</p>
      {error && <p role="alert" className="hint bad">{error}</p>}
    </div>
  )
}
