// Sentence, suggested search terms, and the query recorded on 2a2d0a4 before changing keywords.
// The first two sentences come from #114. All examples are synthetic.
const { keywords } = require('../engine.js');

const cases = [
  ['The minister of health in a televised speech on Tuesday evening said that coffee cures cancer.', 'coffee cures cancer', 'minister health televised speech'],
  ['Residents of the small coastal town of Larkfield were told that tap water causes hair loss.', 'tap water hair loss', 'Residents small coastal town'],
  ['A local radio host said that New York banned diesel taxis.', 'New York diesel taxis', 'local radio host York'],
  ['The review panel concluded that the U.S. bridge needs repairs.', 'U.S. bridge repairs', 'review panel concluded U.S.'],
  ['The principal at the morning assembly announced that school lunches are free.', 'school lunches free', 'principal morning assembly announced'],
  ['Two drivers on the night shift reported that the tunnel flooded.', 'tunnel flooded', 'drivers night shift reported'],
  ['The growers at the autumn fair say that frost ruined the apple harvest.', 'frost apple harvest', 'growers autumn fair frost'],
  ['The leaflet on the waiting room table claims that mint tea improves sleep.', 'mint tea sleep', 'leaflet waiting room table'],
  ['In a short video the team captain confirmed that the final moved to June.', 'final moved June', 'short video team captain'],
  ['The city transport committee warned that ice could close the main road.', 'ice close main road', 'city transport committee ice'],
  ['A spokesperson for the airport said that flights to New Delhi resumed.', 'flights New Delhi resumed', 'spokesperson airport flights Delhi'],
  ['Last night an anonymous caller told us that the river turned green.', 'river turned green', 'Last night anonymous caller'],
  ['A large survey of bus passengers found that ticket prices doubled.', 'bus ticket prices doubled', 'large survey bus passengers'],
  ['The regional science museum says that a lunar eclipse begins at midnight.', 'lunar eclipse midnight', 'regional science museum lunar'],
  ['Reports from three rural clinics suggest that smoke causes headaches.', 'smoke headaches', 'three rural clinics smoke'],
  ['A widely shared message on the noticeboard says that the vaccine contains copper.', 'vaccine contains copper', 'widely shared message noticeboard'],
  ['According to the local transit authority, trains stop at noon.', 'trains stop noon', 'local transit authority trains'],
  ['According to an interview in the Sunday paper, solar panels reduce bills.', 'solar panels bills', 'interview Sunday paper solar'],
  ['According to the harbor master, heavy fog delayed ferries.', 'fog delayed ferries', 'harbor master heavy fog'],
  ['According to a report from the city, New York rents fell.', 'New York rents fell', 'city New York rents'],
  ['After a long discussion at the town hall, the library reopened.', 'library reopened', 'long discussion town hall'],
  ['In an interview at the weekend, a pilot described a meteor shower.', 'pilot meteor shower', 'interview weekend pilot described'],
  ['At the end of the season the bakery sold more rye bread.', 'bakery rye bread', 'end season bakery sold'],
  ['By late Friday afternoon the county had closed the old bridge.', 'county closed bridge', 'late Friday afternoon county'],
  ['The latest survey of housing costs in New York shows a sharp rise.', 'housing costs New York', 'survey housing costs York'],
  ['Officials say rail services in New Zealand have resumed.', 'rail services New Zealand', 'Officials rail services Zealand'],
  ['The U.S. economy grew last year.', 'U.S. economy grew', 'U.S. economy grew last'],
  ['A new mayor took office in New York.', 'mayor office New York', 'mayor office New York'],
  ['New Delhi added bus routes.', 'New Delhi bus routes', 'New Delhi added bus'],
  ['Water freezes at zero degrees.', 'water freezes zero degrees', 'Water freezes zero degrees'],
  ['A battery fire closed the station.', 'battery fire closed station', 'battery fire closed station'],
  ['Red apples contain fiber.', 'red apples fiber', 'Red apples contain fiber'],
  ['Studies prove that coffee always improves memory by 40%.', 'coffee memory', 'coffee memory'],
  ['The U.N. sent food to the city.', 'U.N. sent food city', 'U.N. sent food city'],
  ['The new bridge spans the river.', 'bridge spans river', 'bridge spans river'],
  ['School buses use less fuel in summer.', 'school buses fuel summer', 'School buses use fuel'],
  ['A storm cut power to the island.', 'storm power island', 'storm cut power island'],
  ['The farm sold eggs, milk and cheese.', 'farm eggs milk cheese', 'farm sold eggs milk'],
  ['The weather station recorded rain for three days.', 'weather station rain', 'weather station recorded rain'],
  ['The mayor denied that the park would close.', 'mayor denied park close', 'mayor denied park close'],
  ['The hospital said that it would reopen.', 'hospital reopen', 'hospital reopen'],
  ['The railway confirmed that it had sold out.', 'railway sold out', 'railway sold'],
  ['A survey found that most people agreed.', 'survey agreed', 'survey agreed'],
  ['The council said that it was true.', 'council true', 'council true'],
  ['The tool that cuts glass also cuts tile.', 'tool cuts glass tile', 'tool cuts glass tile'],
  ['The train left before the conductor said that.', 'train left conductor', 'train left conductor'],
  ['The village that won the award planted trees.', 'village award planted trees', 'village won award planted'],
  ['The market sells tea and coffee according to demand.', 'market tea coffee demand', 'market sells tea coffee'],
];

// Compare distinct words, ignoring order and case. Penalize both missing and extra words.
function score(query, expected) {
  const actual = new Set(query.toLowerCase().split(' '));
  const wanted = new Set(expected.toLowerCase().split(' '));
  const hits = [...actual].filter(word => wanted.has(word)).length;
  return 2 * hits / (actual.size + wanted.size);
}

let before = 0;
let after = 0;
let better = 0;
let worse = 0;
for (const [sentence, expected, previous] of cases) {
  const current = keywords(sentence);
  const oldScore = score(previous, expected);
  const newScore = score(current, expected);
  before += oldScore;
  after += newScore;
  if (newScore > oldScore) better++;
  if (newScore < oldScore) {
    worse++;
    console.log('Worse:', sentence, { expected, previous, current });
  }
}

const mean = total => (total / cases.length).toFixed(3);
console.log(`Mean word F1 on ${cases.length} sentences: ${mean(before)} -> ${mean(after)}`);
console.log(`${better} better, ${worse} worse, ${cases.length - better - worse} unchanged`);
