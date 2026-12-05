const PORTFOLIO_URL = 'https://abdo-oraby.myftp.org';

/** Developer signature: fixed English wording and fonts, styled in index.css. */
export default function DevCredit() {
  return (
    <div className="dev-credit" dir="ltr">
      <span className="dev-credit__label">Designed &amp; Developed by</span>
      <a
        className="dev-credit__link"
        href={PORTFOLIO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Abdelrahman Oraby — portfolio"
      >
        <span className="dev-credit__name">Abdelrahman Oraby</span>
        <span className="dev-credit__url">abdo-oraby.myftp.org</span>
      </a>
    </div>
  );
}
