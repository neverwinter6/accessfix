export default function Newsletter() {
  return (
    <section className="newsletter-section" id="newsletter" aria-labelledby="newsletter-title">
      <div className="newsletter-inner">
        <div className="newsletter-copy">
          <p className="eyebrow">The Bean &amp; Leaf letter</p>
          <h2 id="newsletter-title">A little coffee in your inbox.</h2>
          <p>Brew guides, new arrivals and the occasional recipe — written by the people who roast your beans.</p>
        </div>
        <form className="newsletter" onSubmit={(event) => event.preventDefault()}>
          <p className="hint">One email a month. Unsubscribe whenever you like.</p>
          <div className="newsletter-fields">
            <input type="email" name="email" />
            <select name="frequency">
              <option>Monthly</option>
              <option>Weekly</option>
            </select>
          </div>
          <button type="submit">Subscribe</button>
        </form>
      </div>
    </section>
  );
}
