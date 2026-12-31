/** House summary of the rules in our own words. The full guide lives in POMPEN_OF_VERZUIPEN.md. */
export default function Rules() {
  return <div className="pv-rules">
    <p><b>Stay dry.</b> Everyone holds weather cards (1–60). Your lifebuoys come from the hand you were dealt: the rings on its cards, added up and rounded down.</p>
    <ol>
      <li>Two water cards are shown.</li>
      <li>Everyone secretly picks one weather card. All flip together.</li>
      <li>The highest card takes the lower water, the second highest takes the other. Your newest water card is your water level.</li>
      <li>Whoever has the highest water loses a lifebuoy (everyone tied).</li>
      <li>Lose one when you have none and you drown: out for the round, and the next highest water pays too.</li>
    </ol>
    <p>A round ends when the hands are empty or only two boats are left. Score 1 per lifebuoy, +1 for the lowest water, −1 if you drowned.</p>
    <p>Then every hand moves one player to the left. After as many rounds as players, everyone has played every hand. Most points wins.</p>
    <p className="pv-fine">3–5 players: 12 cards, water 1–12. 6 players: 10 cards, water 1–10.</p>
  </div>;
}
