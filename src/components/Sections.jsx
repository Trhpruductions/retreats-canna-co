import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Sprout, ShieldCheck, BookOpen, Compass, Recycle, Handshake } from 'lucide-react'

export function PageIntro({eyebrow, title, description}) { return <section className="page-intro"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="intro-copy">{description}</p>}</section> }
export function SectionHeading({eyebrow, title, copy, align='left'}) { return <div className={`section-heading ${align}`}><p className="eyebrow">{eyebrow}</p><h2>{title}</h2>{copy && <p>{copy}</p>}</div> }
export function CTA({title='Have a conversation with us?', copy='For professional inquiries, ideas, and opportunities that align with our values.', button='Contact Retreats', to='/contact'}) { return <section className="cta-band"><div><p className="eyebrow">OPEN THE DOOR</p><h2>{title}</h2><p>{copy}</p></div><Link className="button button-light" to={to}>{button}<ArrowUpRight size={17}/></Link></section> }
export function ValueCards({items}) { return <div className="cards">{items.map((item,i)=><article className="value-card" key={item.title}><span className="card-number">0{i+1}</span>{item.icon && <span className="card-icon">{item.icon}</span>}<h3>{item.title}</h3><p>{item.copy}</p></article>)}</div> }
export function Roadmap({steps}) { return <div className="roadmap">{steps.map((s,i)=><article className="roadmap-step" key={s.title}><span className="roadmap-dot">0{i+1}</span><div><p className="eyebrow">{s.label}</p><h3>{s.title}</h3><p>{s.copy}</p></div></article>)}</div> }
export const values = [
 {title:'Purpose',copy:'Build a business with a clear reason to exist—and make decisions that honor that purpose.',icon:<Compass/>},
 {title:'Responsibility',copy:'Treat compliance, accountability, and responsible business practices as foundational—not optional.',icon:<ShieldCheck/>},
 {title:'Quality',copy:'Put thoughtful work, careful standards, and continuous improvement ahead of shortcuts.',icon:<Sprout/>},
 {title:'Transparency',copy:'Communicate honestly about our progress, our plans, and what is still being developed.',icon:<BookOpen/>},
 {title:'Sustainability',copy:'Explore smarter resource use and practical ways to reduce our footprint as we grow.',icon:<Recycle/>},
 {title:'Community',copy:'Build relationships based on mutual respect, shared values, and genuine collaboration.',icon:<Handshake/>}
]
export function TextLink({to, children}) { return <Link className="text-link" to={to}>{children}<ArrowRight size={16}/></Link> }
