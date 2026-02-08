import { useState } from 'react'
import './App.css'

function App() {
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('Aristotle')
  const [isSidebarExpanded, setIsSidebarExpanded] = useState(false)
  const [activeSidebarItem, setActiveSidebarItem] = useState('')
  const [showFeedbackModal, setShowFeedbackModal] = useState(false)

  const categories = [
    'Sam Altman',
    'Albert Einstein',
    'Aristotle',
    'Brian Chesky',
    'Charlie Munger'
  ]

  const recentChats = [
    "How do I build a Clawbot?",
    "I want to build iPhone 20",
    "Explain e=mc^2, I am a begin...",
    "How to build friends?",
    "How does booster work by S..."
  ]

  const toggleSidebar = () => {
    setIsSidebarExpanded(!isSidebarExpanded)
  }

  const handleSidebarItemClick = (item) => {
    setActiveSidebarItem(item)
    if (item === 'Feedback') {
      setShowFeedbackModal(true)
    }
  }

  return (
    <div className="app">
      {/* Sidebar */}
      <aside
        className={`sidebar ${isSidebarExpanded ? 'expanded' : 'collapsed'}`}
        onMouseEnter={() => setIsSidebarExpanded(true)}
        onMouseLeave={() => setIsSidebarExpanded(false)}
      >
        <div className="sidebar-header">
          <div className="menu-icon">
            <svg width="26" height="29" viewBox="0 0 26 29" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M25.1152 7.25V21.75L12.5576 29L8.5166 26.667L17.0254 21.7549V11.8955L8.48633 6.96484L0 11.8643V7.25L12.5576 0L25.1152 7.25Z" fill="white" />
            </svg>
          </div>
          {isSidebarExpanded && <span className="sidebar-title">First Principle</span>}
          <button className="enlarge-button" onClick={toggleSidebar}>
            <img src="https://api.builder.io/api/v1/image/assets/TEMP/c7e1f3e73c40d1e3daa2b33e9ce768b259688e1b?width=40" alt="Expand" style={{ transform: isSidebarExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }} />
          </button>
        </div>

        <div className="sidebar-content">
          {/* New Block Button */}
          <button
            className={`sidebar-item new-block ${activeSidebarItem === 'New Block' ? 'active' : ''}`}
            onClick={() => handleSidebarItemClick('New Block')}
          >
            <div className="item-icon">
              <svg width="20" height="24" viewBox="0 0 20 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M20 5.76758V17.3174L10 23.0986L0 17.3174V5.76758L10 0L20 5.76758Z" fill="white" fillOpacity="0.3" />
                <path d="M10 0L20 5.76758V17.3174L10 23.0986L0 17.3174V5.76758L10 0Z" stroke="white" strokeOpacity="0.3" />
              </svg>
              <img src="https://api.builder.io/api/v1/image/assets/TEMP/75321b71603dbbca87b2d8947f76e6bb030ab67a?width=28" className="plus-icon" alt="" />
            </div>
            {isSidebarExpanded && <span className="item-label">NEW BLOCK</span>}
          </button>

          {/* Regular Menu Items */}
          <div className="menu-group">
            <button
              className={`sidebar-item ${activeSidebarItem === 'Blocks' ? 'active' : ''}`}
              onClick={() => handleSidebarItemClick('Blocks')}
            >
              <div className="item-icon">
                <svg width="18" height="21" viewBox="0 0 18 21" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M18 5.19629V15.5889L9 20.7852L6.09668 19.1084L12.1973 15.5879V8.52051L6.07715 4.9873L0 8.49609V5.19629L9 0L18 5.19629Z" fill="white" />
                </svg>
              </div>
              {isSidebarExpanded && <span className="item-label">BLOCKS</span>}
            </button>

            <button
              className={`sidebar-item ${activeSidebarItem === 'Search' ? 'active' : ''}`}
              onClick={() => handleSidebarItemClick('Search')}
            >
              <div className="item-icon">
                <img src="https://api.builder.io/api/v1/image/assets/TEMP/a342c73a3b96bfd96693ce180b50a058227c4b89?width=40" alt="Search" />
              </div>
              {isSidebarExpanded && <span className="item-label">SEARCH</span>}
            </button>

            <button
              className={`sidebar-item ${activeSidebarItem === 'Guide' ? 'active' : ''}`}
              onClick={() => handleSidebarItemClick('Guide')}
            >
              <div className="item-icon">
                <img src="https://api.builder.io/api/v1/image/assets/TEMP/695ae1bd162a53ccdd5c9825feab115810eff608?width=40" alt="Guide" />
              </div>
              {isSidebarExpanded && <span className="item-label">GOLDEN GUIDE</span>}
            </button>

            <button
              className={`sidebar-item ${activeSidebarItem === 'Community' ? 'active' : ''}`}
              onClick={() => handleSidebarItemClick('Community')}
            >
              <div className="item-icon">
                <img src="https://api.builder.io/api/v1/image/assets/TEMP/5e804aa0fcfcad4f013f25126e94eb7ec26877ce?width=40" alt="Community" />
              </div>
              {isSidebarExpanded && <span className="item-label">COMMUNITY</span>}
            </button>

            <button
              className={`sidebar-item ${activeSidebarItem === 'Feedback' ? 'active' : ''}`}
              onClick={() => handleSidebarItemClick('Feedback')}
            >
              <div className="item-icon">
                <img src="https://api.builder.io/api/v1/image/assets/TEMP/80d6686958ac52747707dcbda002cd7e7c9aa535?width=40" alt="Feedback" />
              </div>
              {isSidebarExpanded && <span className="item-label">FEEDBACK</span>}
            </button>
          </div>

          {/* Recents List (Only visible when expanded) */}
          {isSidebarExpanded && (
            <div className="recents-section">
              <div className="recents-header">Recents</div>
              <div className="recents-list">
                {recentChats.map((chat, index) => (
                  <button key={index} className="recent-item">
                    {chat}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sidebar-footer">
          <img src="https://api.builder.io/api/v1/image/assets/TEMP/165d7f710fe2e0488f76cb589ad359a70145a5f0?width=60" alt="Profile" className="profile-icon" />
        </div>
      </aside>

      {/* Main Content Area */}
      <main className={`main-content ${isSidebarExpanded ? 'shifted' : ''}`}>
        {/* Feedback Modal */}
        {showFeedbackModal && (
          <div className="feedback-modal-overlay">
            <div className="feedback-modal">
              <div className="modal-header">
                <h2>Got ideas or issues</h2>
                <button className="close-btn" onClick={() => setShowFeedbackModal(false)}>×</button>
              </div>
              <p className="modal-subtitle">
                Your feedback matters to the world. We read every message and reply within 24 hours. Honest feedback, good or bad, helps us build a better learning experience.
              </p>

              <div className="feedback-form">
                <div className="form-group">
                  <label>What is your name?</label>
                  <input type="text" placeholder="Justin" className="feedback-input" />
                </div>
                <div className="form-group">
                  <label>Last name</label>
                  <input type="text" placeholder="" className="feedback-input" />
                </div>

                <div className="form-actions">
                  <button className="next-button">NEXT</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Hero Section with Background */}
        <section className="hero-section">
          <div className="hero-background"></div>
          <div className="hero-orb"></div>

          {/* Navigation */}
          <nav className="navigation">
            <div className="logo-block">
              {/* Left empty as logo is now in sidebar, or we can keep a secondary one if needed. 
                   Checking design: The top nav seems independent of sidebar. 
                   Let's keep the existing top nav but maybe hide the logo if it's redundant? 
                   Design shows "First Principle" text still there. */}
              <div className="logo-placeholder" style={{ width: 35 }}></div>
              <span className="logo-text">First Principle</span>
            </div>

            <div className="primary-nav" role="navigation">
              <button type="button" className="nav-item active" aria-current="page">HOME</button>
              <button type="button" className="nav-item">ABOUT</button>
              <button type="button" className="nav-item">TEAM</button>
            </div>

            <button type="button" className="explore-button">
              <svg className="explore-hex" width="8" height="9" viewBox="0 0 8 9" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M4 0L8 2.247V4.546V6.747L4 9L0 6.747V2.247L4 0Z" fill="currentColor" />
              </svg>
              EXPLORE
            </button>

            <div className="home-vertical" aria-hidden="true">HOME</div>

            <button type="button" className="contact-button">CONTACT</button>
            <button type="button" className="mute-button" aria-label="Toggle audio">
              <svg width="26" height="18" viewBox="0 0 26 18" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M26 13.846C26 13.846 24.898 13.846 23.216 13.846C21.533 13.846 22.254 9.6 20.923 9.692C19.591 9.785 19.17 18 18.466 18C17.762 18 15.432 0 13.224 0C11.017 0 8.814 18 7.492 18C6.963 18 6.575 16.848 6.3 15.466C5.784 12.874 3.668 10.8 1.025 10.8H0" stroke="white" strokeWidth="2" strokeMiterlimit="3.994" strokeLinecap="round" />
              </svg>
            </button>
          </nav>

          {/* Hero Content */}
          <div className="hero-content">
            <div className="hero-text">
              <h1 className="hero-title">First Principle</h1>
              <p className="hero-subtitle">Think like a scientist. Learn anything from the fundamental truth.</p>
            </div>

            <h2 className="ai-title">AI FOR ALL BUILDERS</h2>

            {/* Chat Box */}
            <div className="chat-box">
              <input
                type="text"
                placeholder="How to build Starship?…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Ask First Principle AI"
                className="chat-input"
                autoComplete="off"
                spellCheck={false}
              />
              <div className="chat-icons">
                <button type="button" className="icon-button attach" aria-label="Attach file"></button>
                <button type="button" className="icon-button web-search" aria-label="Enable web search"></button>
              </div>
              <div className="chat-right-icons">
                <button type="button" className="icon-button microphone" aria-label="Start voice input"></button>
                <button type="button" className="send-button" aria-label="Send message"></button>
              </div>
            </div>
          </div>
        </section>

        {/* Mission Statement */}
        <section className="mission-section">
          <div className="divider"></div>
          <p className="mission-text">
            Our mission is to bring back the creative mind of humanity through curiosity, deep understanding of how things work, and the courage to build and innovate.
          </p>
        </section>

        {/* Fundamental Blocks */}
        <section className="fundamental-blocks-section">
          <div className="divider"></div>
          <h2 className="section-title">Fundamental Blocks</h2>
          <p className="section-description">
            We built a block interface that aligns with people&apos;s intuition and First Principle reasoning.
          </p>

          <div className="hexagon-container">
            <div className="main-hexagon"></div>
            <div className="hexagon-text">EXPLORE</div>
            <div className="hex-accent hex-1"></div>
            <div className="hex-accent hex-2"></div>
            <div className="hex-accent hex-3"></div>
          </div>
        </section>

        {/* Our Inspiration */}
        <section className="inspiration-section">
          <h2 className="section-title">Our Inspiration</h2>
          <div className="aristotle-card">
            <div className="aristotle-label">Aristotle</div>
            <div className="aristotle-image"></div>
            <p className="aristotle-quote">
              &ldquo;The first principles and the causes are most knowable; for by reason of these, and from these, all other things come to be known...&rdquo;
            </p>
          </div>
        </section>

        {/* Footer with Category Selector */}
        <footer className="footer-section">
          <div className="footer-background"></div>
          <div className="category-selector">
            {categories.map((category) => (
              <button
                type="button"
                key={category}
                className={`category-chip ${activeCategory === category ? 'active' : ''}`}
                onClick={() => setActiveCategory(category)}
                aria-pressed={activeCategory === category}
              >
                {category}
              </button>
            ))}
          </div>

          <div className="footer-nav">
            <button type="button" className="footer-button">CONTACT</button>
            <button type="button" className="footer-button">© Reunify Labs</button>
          </div>

          <div className="scroll-indicator"></div>
        </footer>
      </main>
    </div>
  )
}

export default App
