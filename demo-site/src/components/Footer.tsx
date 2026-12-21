import { CameraIcon, ChatIcon } from "./icons";

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <p className="footer-logo">bean &amp; leaf</p>
          <p>Small-batch coffee roasted in Rome, sourced directly from farms we know by name.</p>
        </div>
        <div className="footer-col">
          <h2>Visit</h2>
          <address>
            Via del Caffè 14
            <br />
            00186 Roma, Italy
          </address>
          <p>
            Mon–Fri 8:00–18:00
            <br />
            Sat–Sun 9:00–16:00
          </p>
        </div>
        <div className="footer-col">
          <h2>Explore</h2>
          <ul>
            <li>
              <a href="/#roasts">Coffee</a>
            </li>
            <li>
              <a href="/#story">Our story</a>
            </li>
            <li>
              <a href="/contact">Visit us</a>
            </li>
            <li>
              <a href="/cart">Cart</a>
            </li>
          </ul>
        </div>
        <div className="footer-col">
          <h2>Follow</h2>
          <div className="footer-social">
            <a href="https://example.com/photos">
              <CameraIcon />
            </a>
            <a href="https://example.com/chat">
              <ChatIcon />
            </a>
          </div>
          <p>
            <a href="mailto:hello@beanandleaf.example">hello@beanandleaf.example</a>
          </p>
        </div>
      </div>
      <div className="footer-bottom">
        <p>© 2026 Bean &amp; Leaf. Demo site for AccessFix.</p>
        <p>Roasted in Rome · Shipped across Europe</p>
      </div>
    </footer>
  );
}
