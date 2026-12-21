export default function Newsletter() {
  return (
    <form className="newsletter" onSubmit={(event) => event.preventDefault()}>
      <p className="hint">One email a month, no spam.</p>
      <input type="email" name="email" />
      <select name="frequency">
        <option>Monthly</option>
        <option>Weekly</option>
      </select>
      <button type="submit">Subscribe</button>
    </form>
  );
}
