import { useInterfaceLanguage } from '../../hooks/useInterfaceLanguage';
export type SeaLanguage = 'en' | 'de';
const de: Record<string, string> = {
  'You received': 'Du hast erhalten',
  'You lost': 'Du hast verloren',
  '58 cards. Endless little possibilities.':
    '58 Karten. Unendlich viele Möglichkeiten.',
  'Invite players': 'Freunde einladen',
  'Close invite panel': 'Einladung schließen',
  'Join link QR code': 'QR-Code zum Beitreten',
  'Game code': 'Spielcode',
  'Share this link or QR to add players mid-game.':
    'Teile diesen Link oder QR-Code vor dem Spielbeginn.',
  Copied: 'Kopiert',
  'Copy link': 'Link kopieren',
  'Invalid settings': 'Ungültige Einstellungen',
  'Invalid target': 'Ungültiges Punkteziel',
  'Invalid fixedRounds': 'Ungültige Rundenzahl',
  'Invalid turnSeconds': 'Ungültige Zugzeit',
  'Your session is missing or expired':
    'Deine Sitzung fehlt oder ist abgelaufen',
  'Enter a nickname': 'Gib einen Spitznamen ein',
  'That nickname is already in use': 'Dieser Spitzname ist bereits vergeben',
  'The lobby is full (4 players)': 'Die Lobby ist voll (4 Personen)',
  'This game has started. Reconnect on your original browser, or wait for the host to return to the lobby.':
    'Das Spiel hat begonnen. Verbinde dich mit deinem ursprünglichen Browser oder warte, bis der Host zur Lobby zurückkehrt.',
  'State changed. Please try again.':
    'Der Spielstand hat sich geändert. Bitte versuche es erneut.',
  'It is not your turn': 'Du bist nicht am Zug',
  'You need at least 7 card points': 'Du brauchst mindestens 7 Kartenpunkte',
  'Not a legal duo': 'Das ist kein gültiges Duo',
  'Choose two cards': 'Wähle zwei Karten',
  'Cards must be in your hand': 'Die Karten müssen auf deiner Hand sein',
  'Complete card acquisition and effects first':
    'Schließe zuerst die Kartenaufnahme und alle Effekte ab',
  'Resolve your current action first':
    'Schließe zuerst deine aktuelle Aktion ab',
  'Host only': 'Nur für den Host',
  'Two to four players are required':
    'Es werden zwei bis vier Personen benötigt',
  'Player count and rules are locked during play':
    'Personenzahl und Regeln sind während des Spiels festgelegt',
  'All games': 'Alle Spiele',
  'Your nickname': 'Dein Spitzname',
  'Create lobby': 'Lobby erstellen',
  'Creating…': 'Wird erstellt…',
  'Join lobby': 'Lobby beitreten',
  'Room code': 'Raumcode',
  'A little paper. A whole ocean.': 'Ein wenig Papier. Ein ganzer Ozean.',
  'Collect a little. Risk a little.': 'Sammle ein wenig. Wage ein wenig.',
  'Build your hand, unfold clever combinations, and choose the perfect moment to end the round.':
    'Sammle Karten, spiele clevere Kombinationen und finde den richtigen Moment, um die Runde zu beenden.',
  '2–4 friends · 30 minutes · One phone each':
    '2–4 Freunde · 30 Minuten · Ein Handy pro Person',
  'How to play & card reference': 'Spielregeln & Kartenübersicht',
  'Your table is taking shape.': 'Euer Ozean nimmt Gestalt an.',
  'Invite your friends. Everyone starts with an empty hand.':
    'Lade deine Freunde ein. Alle beginnen ohne Handkarten.',
  Players: 'Personen',
  Host: 'Host',
  Ready: 'Bereit',
  Offline: 'Offline',
  'Invite players / QR': 'Einladen / QR',
  'Start game': 'Spiel starten',
  'Waiting for the host…': 'Warte auf den Host…',
  Settings: 'Einstellungen',
  'Official rules are the default. Custom targets and fixed rounds are house rules.':
    'Standardmäßig gelten die offiziellen Regeln. Eigene Zielwerte und feste Rundenzahlen sind Hausregeln.',
  'Target score (0 = official)': 'Punkteziel (0 = offiziell)',
  'Fixed rounds (0 = unlimited)': 'Feste Rundenzahl (0 = unbegrenzt)',
  'Turn timer in seconds (0 = off)': 'Zugzeit in Sekunden (0 = aus)',
  'Automatically start next round': 'Nächste Runde automatisch starten',
  'Starting player': 'Startperson',
  Random: 'Zufällig',
  'Apply settings': 'Einstellungen anwenden',
  'Randomize seats': 'Reihenfolge auslosen',
  'Move up': 'Nach oben',
  Remove: 'Entfernen',
  Round: 'Runde',
  Target: 'Ziel',
  'Your turn': 'Du bist dran',
  'Taking a turn': 'Ist am Zug',
  cards: 'Karten',
  total: 'gesamt',
  You: 'Du',
  Protected: 'Geschützt',
  'Public cards': 'Ausgespielte Karten',
  'Revealed hand': 'Aufgedeckte Hand',
  'No duos played yet': 'Noch keine Duos ausgespielt',
  'Draw two': 'Zwei ziehen',
  'Left discard': 'Linke Ablage',
  'Right discard': 'Rechte Ablage',
  Empty: 'Leer',
  'Choose one card to keep. Only you can see these cards.':
    'Wähle eine Karte zum Behalten. Nur du siehst diese Karten.',
  'Keep this card': 'Diese Karte behalten',
  'Place the other card on a discard pile.':
    'Lege die andere Karte auf einen Ablagestapel.',
  'Use the empty pile.': 'Nutze den leeren Stapel.',
  'Discard left': 'Links ablegen',
  'Discard right': 'Rechts ablegen',
  'Choose one pile before looking inside.':
    'Wähle einen Stapel, bevor du hineinsehen darfst.',
  'Retrieve one card. The other pile remains private.':
    'Nimm eine Karte. Der andere Stapel bleibt verborgen.',
  'Take this card': 'Diese Karte nehmen',
  'Choose a hand to steal from.': 'Wähle eine Hand für den Diebstahl.',
  'A random private card will be transferred.':
    'Eine zufällige Handkarte wird übertragen.',
  'Steal from': 'Bestehlen:',
  'Your hand': 'Deine Hand',
  'Your public duos': 'Deine ausgespielten Duos',
  'Your hand is empty. Take a card to begin.':
    'Deine Hand ist leer. Nimm eine Karte, um anzufangen.',
  'Sort hand': 'Hand sortieren',
  'Acquisition order': 'Zugreihenfolge',
  'Card type': 'Kartentyp',
  Colour: 'Farbe',
  'Select two cards to play a duo.':
    'Wähle zwei Karten, um ein Duo auszuspielen.',
  'Play selected duo': 'Ausgewähltes Duo spielen',
  'Available duos': 'Verfügbare Duos',
  'Choose exact cards': 'Karten genau auswählen',
  'End turn': 'Zug beenden',
  STOP: 'STOPP',
  'LAST CHANCE': 'LETZTE CHANCE',
  'Card points': 'Kartenpunkte',
  'Potential colour bonus': 'Möglicher Farbbonus',
  'Score breakdown': 'Punkte erklären',
  Duos: 'Duos',
  Collectors: 'Sammlungen',
  Multipliers: 'Multiplikatoren',
  Mermaids: 'Meerjungfrauen',
  '7 card points unlock STOP and LAST CHANCE. The colour bonus does not count toward 7.':
    'Ab 7 Kartenpunkten sind STOPP und LETZTE CHANCE möglich. Der Farbbonus zählt dafür nicht.',
  'STOP ends the round now. Everyone earns their card points.':
    'STOPP beendet die Runde sofort. Alle erhalten ihre Kartenpunkte.',
  'LAST CHANCE reveals and protects your hand. Each opponent gets a final turn. Ties favour you.':
    'LETZTE CHANCE deckt deine Hand auf und schützt sie. Alle anderen haben einen letzten Zug. Gleichstand zählt für dich.',
  'Confirm STOP': 'STOPP bestätigen',
  'Confirm LAST CHANCE': 'LETZTE CHANCE bestätigen',
  Cancel: 'Abbrechen',
  Close: 'Schließen',
  'Inspect card': 'Karte ansehen',
  Duo: 'Duo',
  Collector: 'Sammlung',
  Multiplier: 'Multiplikator',
  Special: 'Spezial',
  'declared LAST CHANCE with': 'rief LETZTE CHANCE mit',
  'card points.': 'Kartenpunkten.',
  'Final turn remaining': 'Letzter Zug offen',
  'Hand revealed & protected': 'Hand aufgedeckt & geschützt',
  'Game paused': 'Spiel pausiert',
  Resume: 'Fortsetzen',
  'Timer expired. No choice was made for you.':
    'Zeit abgelaufen. Es wurde keine Entscheidung für dich getroffen.',
  'Host controls': 'Host-Steuerung',
  Pause: 'Pausieren',
  'Add 30 seconds': '+30 Sekunden',
  'Restart this round': 'Diese Runde neu starten',
  'Return to lobby': 'Zur Lobby',
  'Play again': 'Erneut spielen',
  'End game': 'Spiel beenden',
  'Open public display': 'Öffentliche Anzeige öffnen',
  'Restarting discards this unfinished round. Earlier scores are preserved.':
    'Der Neustart verwirft diese laufende Runde. Frühere Punkte bleiben erhalten.',
  'Return to the lobby and reset this match?':
    'Zur Lobby zurückkehren und diese Partie zurücksetzen?',
  'End this match?': 'Diese Partie beenden?',
  Confirm: 'Bestätigen',
  'Next round': 'Nächste Runde',
  'Round results': 'Rundenergebnis',
  'Bet won': 'Wette gewonnen',
  'Bet lost': 'Wette verloren',
  'Deck exhausted · no points': 'Nachziehstapel leer · keine Punkte',
  'Four mermaids · instant victory': 'Vier Meerjungfrauen · sofortiger Sieg',
  Victory: 'Sieg',
  'Shared victory': 'Gemeinsamer Sieg',
  'Card score': 'Kartenpunkte',
  'Colour bonus': 'Farbbonus',
  Earned: 'Erhalten',
  Total: 'Gesamt',
  'Round history': 'Rundenverlauf',
  'Reconnecting… Your table is saved.':
    'Verbindung wird hergestellt… Euer Tisch ist gespeichert.',
  'Retry connection': 'Erneut verbinden',
  'Retry same action safely': 'Dieselbe Aktion sicher wiederholen',
  'Use the host’s public-display link.': 'Verwende den Anzeigelink des Hosts.',
  Sound: 'Ton',
  Motion: 'Animation',
  Assistance: 'Spielhilfe',
  On: 'An',
  Off: 'Aus',
  Fullscreen: 'Vollbild',
  'Connection failed': 'Verbindung fehlgeschlagen',
  'Original folded-paper artwork. Private, noncommercial fan adaptation.':
    'Eigene Faltpapier-Illustrationen. Private, nichtkommerzielle Fan-Adaption.',
  'By Bruno Cathala & Théo Rivière · Published by Bombyx':
    'Von Bruno Cathala & Théo Rivière · Verlag Bombyx',
  'Deck colours': 'Deckfarben',
  'Colour totals verified against the official game aids. Type-to-colour mapping is provisional and fixed.':
    'Die Farbanzahlen sind anhand der offiziellen Spielhilfen geprüft. Die Zuordnung zu Kartentypen ist vorläufig und fest.',
  'Draw & collect': 'Ziehen & sammeln',
  'Take the top discard, or draw two privately, keep one, and discard the other. Fill an empty discard pile first.':
    'Nimm die oberste Ablagekarte oder ziehe zwei verdeckt, behalte eine und lege die andere ab. Fülle zuerst eine leere Ablage.',
  'Play duos deliberately': 'Duos bewusst ausspielen',
  'Pairs score in your hand too. Playing a duo protects its cards and triggers its effect. Choose the exact two cards.':
    'Paare geben auch auf der Hand Punkte. Ausspielen schützt die Karten und löst den Effekt aus. Wähle die beiden Karten selbst.',
  'Stop or take a chance': 'Stoppen oder etwas wagen',
  'At 7+ card points you may STOP: everyone scores cards. LAST CHANCE gives opponents a final turn. If nobody beats you, earn cards + colour bonus; opponents earn colour only. Otherwise you earn colour only and all opponents earn cards.':
    'Ab 7 Kartenpunkten darfst du STOPP rufen: Alle punkten mit ihren Karten. LETZTE CHANCE gibt den anderen einen letzten Zug. Übertrifft dich niemand, erhältst du Kartenpunkte + Farbbonus, alle anderen nur den Farbbonus. Sonst erhältst du nur den Farbbonus und alle anderen ihre Kartenpunkte.',
  'Win the ocean': 'Den Ozean gewinnen',
  '2 / 3 / 4 players play to 40 / 35 / 30 points. Highest total wins, then highest points earned in the final round. Remaining ties share victory. Four mermaids win immediately after acquisition is resolved.':
    '2 / 3 / 4 Personen spielen bis 40 / 35 / 30 Punkte. Die höchste Gesamtpunktzahl gewinnt; bei Gleichstand entscheiden die Punkte der letzten Runde, danach wird der Sieg geteilt. Vier Meerjungfrauen gewinnen sofort nach einer vollständig abgeschlossenen Kartenaufnahme.',
  'Timing & table conventions': 'Zeitpunkt & Sonderfälle',
  'Boats immediately begin a new turn, including during LAST CHANCE. Finish other duos or declare before playing boats. At turn end, an empty deck cancels all round points, including during final turns. You may STOP before that check. LAST CHANCE cannot bypass exhaustion. With one deck card, keep it. Effects with no target simply finish.':
    'Boote beginnen sofort einen neuen Zug, auch bei LETZTE CHANCE. Spiele andere Duos oder beende die Runde vor dem Bootsduo. Ist am Zugende der Nachziehstapel leer, erhält niemand Rundenpunkte, auch bei letzten Zügen. STOPP ist vor dieser Prüfung möglich; LETZTE CHANCE umgeht sie nicht. Eine letzte Nachziehkarte wird behalten. Effekte ohne Ziel enden einfach.',
  'Extra turn!': 'Extrazug!',
  'Drew privately': 'Hat verdeckt gezogen',
  'Discarded a card': 'Hat eine Karte abgelegt',
  'Took a discard': 'Hat eine Ablagekarte genommen',
  'Retrieved a card privately': 'Hat verdeckt eine Karte zurückgeholt',
  'Played a crab duo': 'Hat ein Krabbenduo gespielt',
  'Played a fish duo': 'Hat ein Fischduo gespielt',
  'Played a boat duo': 'Hat ein Bootsduo gespielt',
  'Played shark + swimmer': 'Hat Hai + Schwimmer gespielt',
  'Stole a random card': 'Hat eine zufällige Karte gestohlen',
  'Revealed a protected hand': 'Hat die Hand aufgedeckt und geschützt',
  'Started a round': 'Hat eine Runde begonnen',
  'Restarted the round': 'Hat die Runde neu gestartet',
  'No eligible target': 'Kein gültiges Ziel',
  'Ended the game': 'Hat das Spiel beendet',
  'Returned to lobby': 'Zur Lobby zurückgekehrt',
};
export function seaTranslate(language: SeaLanguage, text: string) {
  return language === 'de' ? (de[text] ?? text) : text;
}
export function useSeaLanguage() {
  const { language, setLanguage } = useInterfaceLanguage();
  return {
    language,
    setLanguage,
    t: (text: string) => seaTranslate(language, text),
  };
}
export const SEA_DESCRIPTIONS = {
  crab: [
    'Two crabs score 1 point. Play them to choose one discard pile, privately inspect it, and take any one card without reordering the rest.',
    'Zwei Krabben geben 1 Punkt. Spiele sie aus, wähle einen Ablagestapel, sieh ihn verdeckt durch und nimm eine Karte. Die Reihenfolge bleibt erhalten.',
  ],
  boat: [
    'Two boats score 1 point. Playing them immediately ends this turn and starts another complete turn for you. This also extends your final turn during LAST CHANCE.',
    'Zwei Boote geben 1 Punkt. Ausspielen beendet sofort diesen Zug und beginnt einen vollständigen neuen Zug für dich. Das gilt auch beim letzten Zug bei LETZTE CHANCE.',
  ],
  fish: [
    'Two fish score 1 point. Play them to add the top deck card directly to your hand. You may then play more duos.',
    'Zwei Fische geben 1 Punkt. Spiele sie aus, um die oberste Nachziehkarte zu behalten. Danach darfst du weitere Duos spielen.',
  ],
  shark: [
    'A shark and a swimmer score 1 point. Play them to steal one random private card from an opponent. Played cards and revealed hands are protected.',
    'Hai und Schwimmer geben zusammen 1 Punkt. Ausspielen stiehlt eine zufällige Handkarte einer anderen Person. Ausgespielte Karten und aufgedeckte Hände sind geschützt.',
  ],
  swimmer: [
    'A swimmer pairs with a shark, never another swimmer. The pair scores 1 point and can steal a random card from an unprotected opponent’s hand.',
    'Ein Schwimmer bildet ein Duo mit einem Hai, niemals mit einem anderen Schwimmer. Das Paar gibt 1 Punkt und kann eine zufällige Karte einer ungeschützten Hand stehlen.',
  ],
  shell: [
    '1 / 2 / 3 / 4 / 5 / 6 shells score 0 / 2 / 4 / 6 / 8 / 10 points in total. Keep collectors in hand.',
    '1 / 2 / 3 / 4 / 5 / 6 Muscheln geben insgesamt 0 / 2 / 4 / 6 / 8 / 10 Punkte. Sammlerkarten bleiben auf der Hand.',
  ],
  octopus: [
    '1 / 2 / 3 / 4 / 5 octopuses score 0 / 3 / 6 / 9 / 12 points in total.',
    '1 / 2 / 3 / 4 / 5 Oktopusse geben insgesamt 0 / 3 / 6 / 9 / 12 Punkte.',
  ],
  penguin: [
    '1 / 2 / 3 penguins score 1 / 3 / 5 points in total.',
    '1 / 2 / 3 Pinguine geben insgesamt 1 / 3 / 5 Punkte.',
  ],
  sailor: [
    'One sailor scores 0. Both sailors together score 5 points.',
    'Ein Matrose gibt 0 Punkte, beide Matrosen zusammen geben 5 Punkte.',
  ],
  lighthouse: [
    'Adds 1 point per boat, in hand and played. The lighthouse is not itself a boat.',
    'Gibt zusätzlich 1 Punkt pro Boot auf der Hand und auf dem Tisch. Der Leuchtturm zählt selbst nicht als Boot.',
  ],
  shoal: [
    'Adds 1 point per fish, in hand and played. The shoal is not itself a fish, and sharks are not fish cards.',
    'Gibt zusätzlich 1 Punkt pro Fisch auf der Hand und auf dem Tisch. Der Schwarm zählt nicht als Fisch; Haie zählen ebenfalls nicht.',
  ],
  colony: [
    'Adds 2 points per penguin. The colony is not itself a penguin card.',
    'Gibt zusätzlich 2 Punkte pro Pinguin. Die Kolonie zählt selbst nicht als Pinguinkarte.',
  ],
  captain: [
    'Adds 3 points per sailor. The captain is not itself a sailor.',
    'Gibt zusätzlich 3 Punkte pro Matrose. Der Kapitän zählt selbst nicht als Matrose.',
  ],
  mermaid: [
    'Scores your largest colour group; additional mermaids score the next largest distinct colours. Mermaids themselves are white. All four win the entire game.',
    'Wertet deine größte Farbgruppe. Weitere Meerjungfrauen werten die nächstgrößten verschiedenen Farben. Meerjungfrauen selbst sind weiß. Alle vier gewinnen das ganze Spiel.',
  ],
} as const;
