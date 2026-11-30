import { Routes, Route, Navigate } from 'react-router-dom'
import { Shell } from './components/Layout.jsx'
import AdminDashboard from './admin/AdminDashboard.jsx'
import { Home, About, Philosophy, Company, Journal, Sustainability, FAQ, Contact, Legal } from './pages/Pages.jsx'
function PublicSite(){return <Shell><Routes><Route path="/" element={<Home/>}/><Route path="/about" element={<About/>}/><Route path="/philosophy" element={<Philosophy/>}/><Route path="/company" element={<Company/>}/><Route path="/journal" element={<Journal/>}/><Route path="/sustainability" element={<Sustainability/>}/><Route path="/faq" element={<FAQ/>}/><Route path="/contact" element={<Contact/>}/><Route path="/legal" element={<Legal/>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes></Shell>}
export default function App(){return <Routes><Route path="/admin/*" element={<AdminDashboard/>}/><Route path="/*" element={<PublicSite/>}/></Routes>}
