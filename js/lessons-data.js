// Interactive lessons. Step types:
//  info:  {fen, text, arrows?, show?: square whose moves are highlighted}
//  move:  {fen, text, solution: [uci, reply, uci, ...], accept?: [alternative first moves]}
//  drill: {fen, text, goal: 'mate'|'promote', maxMoves}
export const LESSONS = [
  {
    id: 'pieces', icon: '♞', title: 'Jak táhnou figury', level: 'Začátečník',
    desc: 'Pohyb všech šesti figur a jak brát.',
    steps: [
      { type: 'info', fen: '4k3/8/8/8/3R4/8/8/4K3 w - - 0 1', show: 'd4', text: '<b>Věž</b> táhne libovolně daleko po řádcích a sloupcích. Nemůže přeskakovat jiné figury. Hodnota: 5 pěšců.' },
      { type: 'info', fen: '4k3/8/8/8/3B4/8/8/4K3 w - - 0 1', show: 'd4', text: '<b>Střelec</b> táhne libovolně daleko diagonálně. Zůstává vždy na polích stejné barvy. Hodnota: 3 pěšci.' },
      { type: 'info', fen: '4k3/8/8/8/3Q4/8/8/4K3 w - - 0 1', show: 'd4', text: '<b>Dáma</b> spojuje věž a střelce – nejsilnější figura. Hodnota: 9 pěšců.' },
      { type: 'info', fen: '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1', show: 'd4', text: '<b>Jezdec</b> skáče do tvaru „L“ (2 + 1 pole) a jako jediný může přeskakovat figury. Hodnota: 3 pěšci.' },
      { type: 'info', fen: '4k3/8/8/8/3K4/8/8/8 w - - 0 1', show: 'd4', text: '<b>Král</b> táhne o jedno pole libovolným směrem. Nesmí vstoupit na napadené pole. Je to nejdůležitější figura – jeho ztráta (mat) znamená prohru.' },
      { type: 'info', fen: '4k3/8/8/8/8/8/3P4/4K3 w - - 0 1', show: 'd2', text: '<b>Pěšec</b> táhne jen dopředu o jedno pole, ze základního postavení i o dvě. Bere však šikmo dopředu. Hodnota: 1.' },
      { type: 'move', fen: '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1', text: 'Úkol: Seber věží černého jezdce.', solution: ['d1d5'] },
      { type: 'move', fen: '4k3/8/8/8/2r5/8/8/4KB2 w - - 0 1', text: 'Úkol: Seber střelcem černou věž.', solution: ['f1c4'] },
      { type: 'move', fen: '4k3/8/8/8/4q3/8/5N2/4K3 w - - 0 1', text: 'Úkol: Seber jezdcem černou dámu.', solution: ['f2e4'] },
      { type: 'move', fen: '4k3/8/8/2b1r3/3P4/8/8/4K3 w - - 0 1', text: 'Úkol: Pěšec bere šikmo. Seber cennější figuru!', solution: ['d4e5'] },
    ],
  },
  {
    id: 'special', icon: '♜', title: 'Speciální tahy', level: 'Začátečník',
    desc: 'Rošáda, braní mimochodem a proměna pěšce.',
    steps: [
      { type: 'info', fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', text: '<b>Rošáda</b>: král se posune o dvě pole k věži a věž přeskočí vedle něj. Podmínky: král ani věž ještě netáhli, mezi nimi nic nestojí a král není v šachu ani nepřechází přes napadené pole.', arrows: [['e1', 'g1'], ['h1', 'f1']] },
      { type: 'move', fen: 'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1', text: 'Úkol: Proveď malou rošádu (král na g1).', solution: ['e1g1'] },
      { type: 'info', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', text: '<b>Braní mimochodem (en passant)</b>: černý pěšec právě táhl o dvě pole z d7 na d5 a skončil vedle tvého pěšce. Smíš ho vzít, jako by táhl jen o jedno pole – ale jen hned v tomto tahu.', arrows: [['e5', 'd6']] },
      { type: 'move', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', text: 'Úkol: Seber pěšce mimochodem.', solution: ['e5d6'] },
      { type: 'move', fen: '4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', text: '<b>Proměna</b>: pěšec, který dojde na poslední řadu, se promění v dámu, věž, střelce nebo jezdce. Úkol: Proměň pěšce v dámu.', solution: ['b7b8q'] },
    ],
  },
  {
    id: 'mate', icon: '♚', title: 'Šach, mat a pat', level: 'Začátečník',
    desc: 'Co je šach, jak dát mat a proč se vyhnout patu.',
    steps: [
      { type: 'info', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', text: '<b>Šach</b> = král je napaden. Soupeř musí šach odvrátit: utéct králem, zakrýt se, nebo sebrat útočníka. <b>Mat</b> = šach, ze kterého není úniku. Mat vyhrává partii.' },
      { type: 'move', fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', text: 'Úkol: Dej mat jedním tahem.', solution: ['a1a8'] },
      { type: 'move', fen: 'k7/8/1K6/8/8/8/8/7Q w - - 0 1', text: 'Úkol: Dej mat dámou.', solution: ['h1h8'], acceptMate: true },
      { type: 'move', fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', text: 'Úkol: Tohle je slavný „Šustrův mat“. Najdi ho!', solution: ['h5f7'] },
      { type: 'info', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', text: '<b>Pat</b>: černý je na tahu, není v šachu, ale nemá žádný legální tah. To je <b>remíza</b>! Když vyhráváš, dávej pozor, abys soupeři nechal volné pole.' },
    ],
  },
  {
    id: 'kqk', icon: '♛', title: 'Mat dámou', level: 'Začátečník',
    desc: 'Základní koncovka: král a dáma proti králi.',
    steps: [
      { type: 'info', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', text: 'Postup: dámou zmenšuj prostor soupeřova krále (tah jezdcem od něj), zatlač ho na kraj. Pak přiveď svého krále a dej mat. <b>Pozor na pat!</b>' },
      { type: 'drill', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', text: 'Dej mat do 15 tahů. Soupeř se brání naplno.', goal: 'mate', maxMoves: 15 },
    ],
  },
  {
    id: 'krk', icon: '♖', title: 'Mat věží', level: 'Začátečník',
    desc: 'Král a věž proti králi – technika „krabice“.',
    steps: [
      { type: 'info', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', text: 'Věž odřízne krále v „krabici“. Králem chraň věž a postupně krabici zmenšuj. Mat přijde na kraji desky, když králové stojí naproti sobě (opozice).' },
      { type: 'drill', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', text: 'Dej mat do 25 tahů.', goal: 'mate', maxMoves: 25 },
    ],
  },
  {
    id: 'fork', icon: '🍴', title: 'Vidlička', level: 'Pokročilý začátečník',
    desc: 'Jedna figura napadá dvě najednou.',
    steps: [
      { type: 'info', fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', text: '<b>Vidlička</b>: jedna figura napadá současně dvě (nebo více) soupeřových figur. Nejčastěji ji dělá jezdec. Tady jezdec dává šach a zároveň napadá věž.', arrows: [['c7', 'e8'], ['c7', 'a8']] },
      { type: 'move', fen: 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', text: 'Úkol: Najdi vidličku a vyhraj věž.', solution: ['b5c7', 'e8d7', 'c7a8'] },
      { type: 'move', fen: '4k3/8/8/2n1b3/8/3P4/8/4K3 w - - 0 1', text: 'Úkol: I pěšec umí vidličku!', solution: ['d3d4'] },
      { type: 'move', fen: 'k7/8/8/8/8/1Q6/4K3/7r w - - 0 1', text: 'Úkol: Dáma umí vidličku taky – šach a zároveň napadení věže.', solution: ['b3d5', 'a8b8', 'd5h1'] },
    ],
  },
  {
    id: 'pin', icon: '📌', title: 'Vazba', level: 'Pokročilý začátečník',
    desc: 'Figura se nemůže pohnout, protože by odkryla cennější figuru.',
    steps: [
      { type: 'info', fen: '4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1', text: '<b>Vazba</b>: střelec na b5 napadá jezdce, za kterým stojí král. Jezdec se nesmí pohnout (absolutní vazba).', arrows: [['b5', 'e8']] },
      { type: 'move', fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', text: 'Úkol: Svaž jezdce s králem.', solution: ['f1b5'] },
      { type: 'move', fen: '4k3/8/8/4q3/8/8/5K2/R7 w - - 0 1', text: 'Úkol: Svaž dámu s králem a vyhraj ji.', solution: ['a1e1'] },
    ],
  },
  {
    id: 'discovered', icon: '💥', title: 'Odtažný šach', level: 'Pokročilý',
    desc: 'Odtáhni figuru a odkryj útok jiné.',
    steps: [
      { type: 'info', fen: 'q3k3/8/8/8/4B3/8/4R3/4K3 w - - 0 1', text: '<b>Odtažný šach</b>: střelec stojí mezi věží a králem. Když odtáhne, věž dá šach – a střelec může mezitím napadnout něco jiného.', arrows: [['e2', 'e8']] },
      { type: 'move', fen: 'q3k3/8/8/8/4B3/8/4R3/4K3 w - - 0 1', text: 'Úkol: Odtažným šachem vyhraj dámu.', solution: ['e4d5', 'e8f8', 'd5a8'] },
    ],
  },
  {
    id: 'backrank', icon: '🏰', title: 'Mat na základní řadě', level: 'Pokročilý začátečník',
    desc: 'Král uvězněný vlastními pěšci.',
    steps: [
      { type: 'info', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', text: 'Král za třemi pěšci nemá kam utéct. Věž nebo dáma na poslední řadě dá mat. Proto je dobré udělat králi „okénko“ (např. h3).' },
      { type: 'move', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', text: 'Úkol: Dej mat.', solution: ['d1d8'] },
      { type: 'move', fen: '2r3k1/5ppp/8/8/8/8/5PPP/2R1R1K1 w - - 0 1', text: 'Úkol: Dej mat.', solution: ['c1c8'] },
      { type: 'move', fen: '3r2k1/5ppp/8/8/8/8/4RPPP/4Q1K1 w - - 0 1', text: 'Úkol: Černá věž hlídá základní řadu. Odlákej ji a dej mat (2 tahy).', solution: ['e2e8', 'd8e8', 'e1e8'] },
    ],
  },
  {
    id: 'smothered', icon: '🐴', title: 'Dušený mat', level: 'Pokročilý',
    desc: 'Jezdec matuje krále obklíčeného vlastními figurami.',
    steps: [
      { type: 'move', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', text: 'Úkol: Král je „udušený“ vlastními figurami. Dej mat jezdcem.', solution: ['g5f7'] },
      { type: 'move', fen: 'r6k/6pp/8/6N1/2Q5/B7/8/6K1 w - - 0 1', text: 'Úkol: Slavná Philidorova kombinace – šach jezdcem, dvojšach, oběť dámy a dušený mat! (4 tahy)', solution: ['g5f7', 'h8g8', 'f7h6', 'g8h8', 'c4g8', 'a8g8', 'h6f7'] },
    ],
  },
  {
    id: 'opening', icon: '🚀', title: 'Principy zahájení', level: 'Začátečník',
    desc: 'Centrum, vývin, bezpečí krále.',
    steps: [
      { type: 'info', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', text: '3 zlatá pravidla zahájení:<br>1. <b>Ovládni centrum</b> (e4, d4, e5, d5).<br>2. <b>Vyviň figury</b> – jezdce a střelce – směrem do centra.<br>3. <b>Zarošuj</b> a dostaň krále do bezpečí.<br>A navíc: netahej dámou brzy a netahej jednou figurou dvakrát.', arrows: [['e2', 'e4'], ['d2', 'd4']] },
      { type: 'move', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', text: 'Úkol: Zahraj pěšcem do centra (o dvě pole).', solution: ['e2e4'], accept: ['d2d4', 'e2e4'] },
      { type: 'move', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', text: 'Úkol: Vyviň jezdce směrem do centra – nejlépe tak, aby napadal pěšce e5.', solution: ['g1f3'] },
      { type: 'move', fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', text: 'Úkol: Vyviň střelce na aktivní pole, kde míří na slabé pole f7.', solution: ['f1c4'], accept: ['f1c4', 'f1b5'] },
      { type: 'move', fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5', text: 'Úkol: Dostaň krále do bezpečí.', solution: ['e1g1'] },
    ],
  },
  {
    id: 'kpk', icon: '♙', title: 'Pěšcová koncovka a opozice', level: 'Pokročilý',
    desc: 'Jak dovést pěšce do dámy.',
    steps: [
      { type: 'info', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', text: '<b>Opozice</b>: králové stojí proti sobě s jedním polem mezi nimi. Kdo NENÍ na tahu, „má opozici“ a vyhrává souboj králů. Pravidlo: <b>král před pěšcem</b> je klíč k výhře.' },
      { type: 'drill', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', text: 'Proměň pěšce v dámu (a neztrať ji). Pozor na pat!', goal: 'promote', maxMoves: 12 },
      { type: 'drill', fen: '8/8/3k4/8/3K4/8/3P4/8 w - - 0 1', text: 'Těžší: Vyhraj tuto pozici a proměň pěšce. Tip: Králové stojí v opozici a ty jsi na tahu – pomůže čekací tah pěšcem o jedno pole.', goal: 'promote', maxMoves: 20 },
    ],
  },
  {
    id: 'lucena', icon: '🌉', title: 'Lucenova pozice (stavění mostu)', level: 'Pokročilý',
    desc: 'Nejdůležitější věžová koncovka.',
    steps: [
      { type: 'info', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', text: 'Tvůj král je zavřený před pěšcem. Plán „stavění mostu“: 1. dej šach a odežeň černého krále dál, 2. věž na 4. řadu, 3. vylez králem, a když tě věž šachuje zezadu, zakryj se věží (most).' },
      { type: 'drill', fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', text: 'Postav most a proměň pěšce.', goal: 'promote', maxMoves: 20 },
    ],
  },
];
