export default function Contact() {
  return (
    <main className="page contact-page" id="main">
      <div className="page-head">
        <p className="eyebrow">Visit us</p>
        <h1>Come for the coffee. Stay for the conversation.</h1>
        <p className="lead">
          Our roastery and espresso bar sit in the heart of Rome. Stop by for a cup, a bag of beans, or a chat about
          brewing.
        </p>
      </div>

      <div className="visit-grid">
        <figure className="visit-photo">
          <img
            src="/images/visit.jpg"
            width="1400"
            height="960"
            loading="lazy"
            alt="The Bean & Leaf espresso bar with wooden tables, hanging lamps and a large plant."
          />
          <figcaption className="photo-caption">The front room on a quiet morning.</figcaption>
        </figure>
        <div className="visit-info">
          <h2>Find us</h2>
          <address>
            Via del Caffè 14
            <br />
            00186 Roma, Italy
          </address>
          <p>
            <a href="mailto:hello@beanandleaf.example">hello@beanandleaf.example</a>
            <br />
            <a href="tel:+390612345678">+39 06 1234 5678</a>
          </p>
          <h2>Opening hours</h2>
          <dl className="hours">
            <div>
              <dt>Monday – Friday</dt>
              <dd>8:00 – 18:00</dd>
            </div>
            <div>
              <dt>Saturday – Sunday</dt>
              <dd>9:00 – 16:00</dd>
            </div>
          </dl>
        </div>
      </div>

      <section className="contact-form-section" aria-labelledby="contact-form-title">
        <div className="section-head">
          <div>
            <p className="eyebrow">Say hello</p>
            <h2 id="contact-form-title">Send us a note</h2>
          </div>
          <p className="section-intro">
            Questions about an order, a coffee, or a workshop? We usually reply within one working day.
          </p>
        </div>
        <form className="contact-form" onSubmit={(event) => event.preventDefault()}>
          <div className="field">
            <label htmlFor="contact-name">Name</label>
            <input id="contact-name" name="name" type="text" autoComplete="name" required />
          </div>
          <div className="field">
            <label htmlFor="contact-email">Email</label>
            <input id="contact-email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="field field-wide">
            <label htmlFor="contact-message">Message</label>
            <textarea id="contact-message" name="message" rows={5} required></textarea>
          </div>
          <button type="submit" className="button button-dark">
            Send message
          </button>
        </form>
      </section>
    </main>
  );
}
