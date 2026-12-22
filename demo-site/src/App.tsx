import Footer from "./components/Footer";
import Header from "./components/Header";
import Newsletter from "./components/Newsletter";
import Products from "./components/Products";
import Cart from "./pages/Cart";
import Contact from "./pages/Contact";

function Home() {
  return (
    <main id="main">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">A coffee roastery on Via del Caffè</p>
          <h1>Coffee that tastes like where it&apos;s from.</h1>
          <p className="lead">
            Small-batch beans from farms we visit, roasted every Monday and on your doorstep within 48 hours.
          </p>
          <div className="hero-actions">
            <a className="button button-primary" href="#roasts">
              Shop this week&apos;s roasts
            </a>
            <a className="button button-outline" href="/contact">
              Visit the roastery
            </a>
          </div>
          <p className="hero-note">Free shipping over €35 · Roasted to order · Compostable bags</p>
        </div>
        <div className="hero-media">
          <img src="/images/hero.jpg" width="1600" height="1067" />
          <span className="photo-caption">Three cups, one table.</span>
        </div>
      </section>

      <section className="info-strip" aria-label="Why Bean & Leaf">
        <ul>
          <li>
            <span>Where</span>
            <strong>Via del Caffè 14, Roma</strong>
          </li>
          <li>
            <span>Hours</span>
            <strong>Mon–Fri 8–18 · Sat–Sun 9–16</strong>
          </li>
          <li>
            <span>Roasting</span>
            <strong>Small batches every Monday</strong>
          </li>
          <li>
            <span>Shipping</span>
            <strong>Free over €35, sent within 48 h</strong>
          </li>
        </ul>
      </section>

      <Products />

      <section className="story" id="story" aria-labelledby="story-title">
        <div className="story-inner">
          <figure className="story-media">
            <img
              src="/images/story.jpg"
              width="1400"
              height="933"
              loading="lazy"
              alt="Water being poured over a paper filter into a glass pour-over brewer."
            />
            <figcaption className="photo-caption">The bar, just before opening.</figcaption>
          </figure>
          <div className="story-copy">
            <p className="eyebrow">How the room got this way</p>
            <h2 id="story-title">Roasted in small batches, never rushed.</h2>
            <p>
              We buy green coffee from nine farms across Ethiopia, Colombia and Peru. Every lot is cupped before it
              reaches the roaster, then roasted in 12 kg batches to bring out the sweetness and clarity we look for.
            </p>
            <p>
              We roast on Mondays, rest the beans for two days and ship on Wednesdays. If you order before Sunday
              evening, your coffee is on its way the same week.
            </p>
            <blockquote className="story-quote">
              <p>&ldquo;The best cup is the one you share.&rdquo;</p>
              <footer>— Bean &amp; Leaf, on the wall by the roaster</footer>
            </blockquote>
            <a className="button button-outline" href="/contact">
              Visit the roastery
            </a>
          </div>
        </div>
      </section>

      <Newsletter />
    </main>
  );
}

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      {path === "/cart" ? <Cart /> : path === "/contact" || path === "/account" ? <Contact /> : <Home />}
      <Footer />
    </>
  );
}
