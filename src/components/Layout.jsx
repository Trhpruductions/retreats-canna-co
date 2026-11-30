import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Leaf, Menu, X, ArrowUpRight } from 'lucide-react'

const nav = [
  ['About', '/about'], ['Philosophy', '/philosophy'], ['Company', '/company'],
  ['Journal', '/journal'], ['Sustainability', '/sustainability'], ['FAQ', '/faq'], ['Contact', '/contact']
]

export function Header() {
  const [open, setOpen] = useState(false)
  return <header className="header">
    <Link to="/" className="brand" onClick={() => setOpen(false)} aria-label="Retreats Canna Co home">
      <span className="brand-mark"><Leaf size={22} /></span>
      <span className="brand-text"><strong>RETREATS</strong><small>CANNA CO.</small></span>
    </Link>
    <nav className={`nav ${open ? 'nav-open' : ''}`} aria-label="Main navigation">
      {nav.map(([label, path]) => <NavLink key={path} to={path} onClick={() => setOpen(false)} className={({isActive}) => isActive ? 'active' : ''}>{label}</NavLink>)}
      <Link className="nav-cta" to="/contact" onClick={() => setOpen(false)}>Get in touch <ArrowUpRight size={15}/></Link>
    </nav>
    <button className="menu-toggle" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'}>{open ? <X/> : <Menu/>}</button>
  </header>
}

export function Footer() {
  return <footer className="footer">
    <div className="footer-top">
      <Link to="/" className="brand footer-brand"><span className="brand-mark"><Leaf size={22}/></span><span className="brand-text"><strong>RETREATS</strong><small>CANNA CO.</small></span></Link>
      <p>Rooted in purpose.<br/>Growing with intention.</p>
      <div className="footer-links"><Link to="/about">About</Link><Link to="/journal">Journal</Link><Link to="/contact">Contact</Link><Link to="/legal">Legal & notices</Link></div>
    </div>
    <div className="footer-bottom"><span>© 2025 Retreats Canna Co. All rights reserved.</span><span>Built with purpose in Texas.</span></div>
  </footer>
}

export function Shell({ children }) { return <><Header/><main>{children}</main><Footer/></> }
