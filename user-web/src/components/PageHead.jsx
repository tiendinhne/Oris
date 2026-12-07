import { Link } from 'react-router-dom'
import { Icon } from './Icons'

export default function PageHead({ title, sub, back }) {
  return (
    <div className="page-head">
      {back && <Link to={back} className="icon-btn back" aria-label="Quay lại"><Icon name="back" size={22} strokeWidth={2} /></Link>}
      <div className="follow-names"><h1>{title}</h1>{sub && <span className="muted small">{sub}</span>}</div>
    </div>
  )
}
