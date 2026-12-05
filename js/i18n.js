// Czech translation layer. The app is written in English; when Czech is chosen, text is translated as it
// appears on screen: exact phrases from CS, sentences with times/names through RX patterns, and " · "-joined
// pieces one by one. Things you typed yourself (task names, places) stay as they are unless they exactly
// match a built-in word (e.g. a meal called "Lunch").
import { S } from './store.js';

export const lang = () => {
  const l = S.settings.lang || 'auto';
  if (l !== 'auto') return l;
  return /^cs|^sk/i.test(navigator.language || '') ? 'cs' : 'en';
};
export const locale = () => (lang() === 'cs' ? 'cs-CZ' : 'en-GB');

const CS = {
  // tabs, headers
  'Plan': 'Plán', 'Habits': 'Návyky', 'Tasks': 'Úkoly', 'Items': 'Věci', 'Settings': 'Nastavení',
  'Today': 'Dnes', 'Tomorrow': 'Zítra', 'Yesterday': 'Včera', 'Week': 'Týden', 'Replan': 'Přeplánovat', '↻ Replan': '↻ Přeplánovat',
  '↻ Replan rest of day': '↻ Přeplánovat zbytek dne',
  'Add': 'Přidat', 'Save': 'Uložit', 'Set': 'Nastavit', 'Use': 'Použít', 'Use it': 'Použít', 'Open': 'Otevřít', 'Delete': 'Smazat', 'Edit': 'Upravit',
  'Done': 'Hotovo', 'Next': 'Dál', 'Skip': 'Přeskočit', 'Keep as is': 'Ponechat', 'Undo': 'Zpět', 'Yes': 'Ano', 'No': 'Ne', 'None': 'Nic', 'Copy': 'Kopírovat',
  'Copied': 'Zkopírováno', 'Create': 'Vytvořit', 'Show': 'Zobrazit', 'Got it': 'Rozumím', 'Not now': 'Teď ne', 'Not yet': 'Ještě ne', 'Choose…': 'Vybrat…',
  'Close': 'Zavřít', 'Back': 'Zpět', 'Update': 'Aktualizovat', 'Other': 'Jiné', 'Any': 'Jakékoli', 'Auto': 'Automaticky', 'Automatic': 'Automaticky',
  'Planned': 'Naplánováno', 'Not planned yet': 'Zatím nenaplánováno', 'Skipped': 'Vynecháno', 'Eaten': 'Snědeno', 'Edited': 'Upraveno',
  'Moved by you': 'Přesunuto vámi', 'fixed by you': 'zafixováno vámi', 'Finished now': 'Hotovo teď', 'Free': 'Volno',
  // plan
  'Get ready': 'Příprava', 'Wake up': 'Vstávání', 'Bedtime': 'Spánek', 'Break': 'Pauza', 'Trip': 'Cesta', 'Back home': 'Domů',
  'Your plan changed': 'Plán se změnil', 'Updated on its own': 'Aktualizováno samo', 'Found a better plan': 'Našel jsem lepší plán',
  'Using the better plan': 'Používám lepší plán', 'Your changes aren\'t in the plan yet': 'Vaše změny ještě nejsou v plánu',
  "Didn't fit today": 'Dnes se nevešlo', 'These stay on your list and come back tomorrow.': 'Zůstávají v seznamu a vrátí se zítra.',
  'Nothing planned. Add tasks or events with the + button': 'Nic naplánováno. Přidejte úkoly nebo události tlačítkem +',
  'Nothing was planned for this day.': 'Na tento den nebylo nic naplánováno.', 'Plan my day': 'Naplánovat můj den',
  'Connect your Apple Calendar in Settings and your events appear here automatically.': 'Připojte Apple Kalendář v Nastavení a události se tu objeví samy.',
  'These overlap — which will you go to?': 'Tyto se překrývají — kam půjdete?', 'These overlap. Which will you go to?': 'Tyto se překrývají. Kam půjdete?', 'Both are fine': 'Obojí je v pořádku',
  'Same place as before': 'Stejné místo jako předtím', 'Online / no travel': 'Online / bez cesty', 'Home': 'Domov', 'At home': 'Doma',
  'no location in calendar': 'v kalendáři chybí místo', 'Location unknown': 'Místo neznámé', 'Online': 'Online',
  'Which place do you mean?': 'Které místo myslíte?', 'Name of the place or its address': 'Název místa nebo adresa',
  'No match found. Check the spelling, or add the street and town.': 'Nic nenalezeno. Zkontrolujte pravopis nebo přidejte ulici a město.',
  'Where? name of the place or its address (optional)': 'Kde? název místa nebo adresa (nepovinné)',
  'Open directions in Google Maps': 'Otevřít navigaci v Google Mapách', 'Open in Maps': 'Otevřít v Mapách',
  'Choose how to get there': 'Jak se tam dostat', 'Public transport — use only': 'Hromadná doprava — jen', 'Drive to a station, then public transport': 'Autem na stanici, pak hromadnou dopravou',
  'e.g. a train station or P+R': 'např. nádraží nebo P+R', 'Save as a transfer point': 'Uložit jako přestupní bod',
  'Extra time, just to be sure': 'Časová rezerva pro jistotu', 'Change how I get there': 'Změnit způsob cesty',
  'Public transport': 'Hromadná doprava', 'Car': 'Auto', 'Walk': 'Pěšky', 'Bike': 'Kolo', 'Bus': 'Autobus', 'Train': 'Vlak', 'Tram': 'Tramvaj', 'Metro': 'Metro',
  'Fastest': 'Nejrychleji', 'Can it move to another time?': 'Může se to přesunout na jindy?', 'Back where it was': 'Zpět, kde to bylo',
  'Back to the calendar\'s time': 'Zpět na čas z kalendáře', 'Keep it here when replanning': 'Nechat tady při přeplánování', 'Kept here when replanning': 'Při přeplánování zůstane tady',
  'Let the planner choose again': 'Ať plánovač vybere znovu', 'Fixed here · let the planner move it': 'Zafixováno · ať to plánovač přesune',
  'Needs more time?': 'Potřebuje víc času?', 'I\'ll be late': 'Přijdu pozdě', 'Running late +15 min': 'Mám zpoždění +15 min', 'Not today': 'Dnes ne',
  'Freed up the rest of the time': 'Zbytek času uvolněn', 'Only changes this plan. Your calendar stays as it is.': 'Mění jen tento plán. Kalendář zůstane, jak je.',
  'Delete event': 'Smazat událost', 'Edit in planner (name, time)': 'Upravit v plánovači (název, čas)', 'Change location': 'Změna místa', 'Change of location': 'Změna místa',
  'Where you\'ll be from a certain time': 'Kde budete od určitého času', 'Something at a fixed time': 'Něco v pevný čas',
  'Something to get done': 'Něco, co je potřeba udělat', 'Something you do regularly': 'Něco, co děláte pravidelně',
  'Event': 'Událost', 'Task': 'Úkol', 'Habit': 'Návyk', 'Meal': 'Jídlo', 'Item': 'Věc',
  'What happened with these?': 'Co se s tímhle stalo?', 'That\'s all': 'To je vše', 'Yes, today': 'Ano, dnes',
  'Add something fun to my tasks': 'Přidat něco zábavného do úkolů', 'Time for yourself': 'Čas pro sebe', 'From your list': 'Z vašeho seznamu',
  'Kept free so the day is not all work. Change how much in Settings.': 'Necháno volné, aby den nebyl jen práce. Kolik, změníte v Nastavení.',
  'something fun or relaxing': 'něco zábavného nebo odpočinkového',
  'Times are rough estimates. Add a Google Maps key in Settings for live traffic and timetables.': 'Časy jsou hrubý odhad. Pro aktuální dopravu a jízdní řády přidejte klíč Google Maps v Nastavení.',
  'Welcome! Quick setup': 'Vítejte! Rychlé nastavení',
  'A deadline will be missed': 'Termín nebude splněn',
  // tasks list
  'Sort and filter': 'Řazení a filtr', 'Group by': 'Seskupit podle', 'Category': 'Kategorie', 'Priority': 'Priorita', 'My order': 'Moje pořadí',
  'All': 'Vše', 'High': 'Vysoká', 'Normal': 'Normální', 'Low': 'Nízká', 'Due soon': 'Brzký termín', 'No category': 'Bez kategorie',
  'High priority': 'Vysoká priorita', 'Normal priority': 'Normální priorita', 'Low priority': 'Nízká priorita',
  'Later': 'Později', 'Blocked': 'Blokované', 'Clear done tasks': 'Smazat hotové úkoly', 'No habits yet.': 'Zatím žádné návyky.',
  'After waking up': 'Po probuzení', 'During the day': 'Během dne', 'After a task': 'Po úkolu', 'Arriving home': 'Po příchodu domů', 'Before bed': 'Před spaním',
  'Nothing here with this filter.': 'S tímto filtrem tu nic není.', 'No tasks yet. Type one above, or paste a whole list.': 'Zatím žádné úkoly.',
  // task editor
  'Time needed': 'Potřebný čas', 'Splitting': 'Dělení', 'In one go': 'Najednou', 'At least 5 min': 'Aspoň 5 min', 'One go': 'Najednou',
  'Deadline': 'Termín', 'No deadline': 'Bez termínu', 'Done by': 'Hotovo do', 'Preferences': 'Preference', 'Rules': 'Pravidla', 'More': 'Další',
  'Time of day': 'Denní doba', 'Any time': 'Kdykoli', 'Morning': 'Ráno', 'Midday': 'Poledne', 'Afternoon': 'Odpoledne', 'Evening': 'Večer',
  'Days': 'Dny', 'Any day': 'Kterýkoli den', 'Weekdays': 'Pracovní dny', 'Weekends': 'Víkendy', 'Every day': 'Každý den',
  'Effort': 'Náročnost', 'Light': 'Lehké', 'Hard': 'Náročné', 'Where': 'Kde', 'Anywhere': 'Kdekoli', 'Items needed': 'Potřebné věci',
  'Only on this date': 'Jen v tento den', 'Only on': 'Jen v', 'Not before': 'Ne dřív než', 'Only after (a rule)': 'Jen po (pravidlo)',
  'Ideally after': 'Ideálně po', 'Before': 'Před', 'After': 'Po', 'Before…': 'Před…', 'After…': 'Po…', 'After what?': 'Po čem?', 'Before what?': 'Před čím?',
  'Blocked by something?': 'Blokuje to něco?', 'Until I unblock': 'Dokud neodblokuji', 'Until a date': 'Do data', 'Until a task is done': 'Dokud není hotový úkol',
  'Waiting for… (optional)': 'Čekám na… (nepovinné)', 'Choose a task…': 'Vyberte úkol…', 'During these events': 'Během těchto událostí',
  'Alongside a task': 'Souběžně s úkolem', 'Alongside a task: none': 'Souběžně s úkolem: žádný', 'Over several days': 'Na více dní',
  'Pieces of 15+ min': 'Části 15+ min', 'Pieces of 30+ min': 'Části 30+ min', 'Open the full editor': 'Otevřít celý editor',
  'Preferred': 'Preferované', 'Required': 'Povinné', 'Leave it out today': 'Dnes vynechat', 'Leave it out tomorrow': 'Zítra vynechat',
  'Delete task': 'Smazat úkol', 'Delete habit': 'Smazat návyk', 'Mark as done': 'Označit jako hotové', 'Fun': 'Zábava',
  'Fun: counts toward your time for yourself.': 'Zábava: počítá se do času pro sebe.',
  'Never planned after the deadline. The closer it gets, the higher it moves.': 'Nikdy se neplánuje po termínu. Čím blíž, tím výš se posouvá.',
  'Strict: the planner never breaks these.': 'Přísné: plánovač je nikdy neporuší.',
  'A rule: never planned on other days.': 'Pravidlo: nikdy se neplánuje v jiné dny.', 'A rule: never planned outside this.': 'Pravidlo: nikdy se neplánuje mimo tento čas.',
  'A hint: planned like this when it fits.': 'Tip: naplánuje se takto, když se to vejde.',
  'Events where you can do this too (e.g. emails on the train), or a task to do it alongside (e.g. a podcast while cleaning).': 'Události, při kterých to jde dělat také (např. e-maily ve vlaku), nebo úkol, se kterým to jde souběžně (např. podcast při úklidu).',
  'E.g. a lunch box. Planned where the item is, or you get a reminder to bring it.': 'Např. krabička na oběd. Naplánuje se tam, kde věc je, nebo dostanete připomínku si ji vzít.',
  'E.g. after Gym, or before Work. Only planned on days with that event.': 'Např. po Posilovně nebo před Prací. Plánuje se jen ve dny s touto událostí.',
  'Comes back every day, or on the days set under Rules. Ticking it off counts for that day only.': 'Vrací se každý den, nebo ve dny nastavené v Pravidlech. Odškrtnutí platí jen pro daný den.',
  'Work on it a bit each day instead of all at once. With a deadline, Auto splits the time evenly until then; without one, 1h a day.': 'Pracovat na tom trochu každý den místo najednou. S termínem rozdělí čas rovnoměrně, bez něj 1 h denně.',
  'Demanding tasks get a longer break after them and aren\'t planned back to back.': 'Po náročných úkolech je delší pauza a neplánují se hned za sebou.',
  'High: planned before other tasks, earlier in the day, and started in pieces if needed. Low: planned only when there is time left; it may wait for another day. A close deadline raises the priority on its own.': 'Vysoká: plánuje se před ostatními, dříve během dne a případně po částech. Nízká: jen když zbude čas; může počkat na jiný den. Blízký termín prioritu zvýší sám.',
  'Split: done in pieces of any length, each at least this long, fitting into free gaps. Auto: long tasks may be split into pieces of 20 min or more.': 'Dělení: po částech, každá aspoň takto dlouhá, do volných mezer. Automaticky: dlouhé úkoly se můžou dělit na části od 20 min.',
  // add flow
  'What do you need to do?': 'Co potřebujete udělat?', 'What do you want to do regularly?': 'Co chcete dělat pravidelně?', 'Which category?': 'Jaká kategorie?',
  'How long will it take?': 'Jak dlouho to zabere?', 'Split it into pieces?': 'Rozdělit na části?', 'Where does it happen?': 'Kde se to děje?',
  'How important is it?': 'Jak je to důležité?', 'By when must it be done?': 'Do kdy to musí být hotové?', 'What do you need for it?': 'Co k tomu potřebujete?',
  'Anything else?': 'Ještě něco?', 'Looks good?': 'Vypadá to dobře?', 'When during the day?': 'Kdy během dne?', 'On which days?': 'Ve které dny?',
  'After which task?': 'Po kterém úkolu?', 'New task': 'Nový úkol', 'New habit': 'Nový návyk', 'Add task': 'Přidat úkol', 'Add habit': 'Přidat návyk',
  '+ New category': '+ Nová kategorie', '+ New': '+ Nové', '+ Another place': '+ Jiné místo', 'Category name': 'Název kategorie',
  'Tap a line to change it.': 'Klepnutím na řádek ho změníte.', 'Pick one or more.': 'Vyberte jedno nebo víc.', 'Importance': 'Důležitost', 'Takes': 'Trvá',
  'Needs': 'Potřebuje', 'nothing': 'nic', 'none': 'žádná', 'anywhere': 'kdekoli', 'any time': 'kdykoli', 'every day': 'každý den', 'When': 'Kdy',
  'Add': 'Přidat', 'Add item': 'Přidat věc', 'Item name': 'Název věci', 'Something else, e.g. Camera': 'Něco jiného, např. Foťák', 'Something else, e.g. Gym bag': 'Něco jiného, např. Taška na cvičení',
  'Enter a time, e.g. 15h or 90': 'Zadejte čas, např. 15h nebo 90', 'Try e.g. 1h30 or 50': 'Zkuste např. 1h30 nebo 50', 'e.g. 1h30 or 50': 'např. 1h30 nebo 50', 'e.g. 15h, 1h30 or 50': 'např. 15h, 1h30 nebo 50',
  'Event name, e.g. Gym': 'Název události, např. Posilovna', 'Start': 'Začátek', 'End': 'Konec', 'Date': 'Datum', 'Time': 'Čas', 'Name': 'Název',
  'Add & replan': 'Přidat a přeplánovat', 'Save & replan': 'Uložit a přeplánovat', 'Where?': 'Kde?', 'What?': 'Co?', 'What is it?': 'Co to je?',
  'At what time?': 'V kolik?', 'At a set time': 'V pevný čas', 'Friday': 'Pátek', 'Sunday': 'Neděle',
  // items
  'No items yet.': 'Zatím žádné věci.', 'New item': 'Nová věc', 'Always with me': 'Vždy u sebe', 'Stays at home': 'Zůstává doma', 'Stays there': 'Zůstává tam',
  'Taking it with you': 'Berete ji s sebou', 'Needed for': 'Potřeba pro', 'Nothing yet. Add it to a task or an event.': 'Zatím nic. Přidejte ji k úkolu nebo události.',
  'Where the item normally is. Tasks needing it can be done there.': 'Kde věc obvykle je. Úkoly, které ji potřebují, se dají dělat tam.',
  'Counted as with you every day. Otherwise the planner asks when it matters and reminds you to pack it.': 'Počítá se, že ji máte vždy u sebe. Jinak se plánovač zeptá, když na tom záleží, a připomene vám ji zabalit.',
  'Items your tasks or events need. By default an item is at home and you can take it with you; the plan reminds you to bring it. Items kept somewhere else (e.g. the office printer) are only available there.': 'Věci, které úkoly nebo události potřebují. Věc je standardně doma a můžete ji vzít s sebou; plán připomene, ať ji vezmete. Věci uložené jinde (např. tiskárna v kanceláři) jsou dostupné jen tam.',
  'Remembered for every event with this name. The plan reminds you on the way there.': 'Zapamatováno pro každou událost s tímto názvem. Plán vám to připomene cestou.',
  // settings
  'Changes save automatically': 'Změny se ukládají automaticky', 'Apple Calendar': 'Apple Kalendář', 'Home and travel': 'Domov a cestování',
  'Your day': 'Váš den', 'Breaks and tasks': 'Pauzy a úkoly', 'Meals': 'Jídla', 'Appearance': 'Vzhled', 'Remembered places': 'Zapamatovaná místa',
  'Backup': 'Záloha', 'About the app': 'O aplikaci', 'Home address': 'Adresa domova', 'Start from my current GPS location when replanning': 'Při přeplánování začít z aktuální polohy GPS',
  'I have a car available': 'Mám k dispozici auto', 'Preferred way to travel': 'Preferovaný způsob cestování', 'Plan the trip back home at the end of the day': 'Naplánovat cestu domů na konci dne',
  'Advanced': 'Pokročilé', 'Usually wake up': 'Obvykle vstávám', 'Get ready before leaving home (min)': 'Příprava před odchodem z domu (min)', 'Plan ahead (days)': 'Plánovat dopředu (dny)',
  'Break between tasks (min)': 'Pauza mezi úkoly (min)', 'Default task length (min)': 'Výchozí délka úkolu (min)', 'Break during a task every (min)': 'Pauza během úkolu každých (min)',
  'Break length (min)': 'Délka pauzy (min)', 'Split long tasks (45 min+) into chunks when needed': 'Dlouhé úkoly (45+ min) podle potřeby dělit na části',
  'Time for yourself per day (min)': 'Čas pro sebe denně (min)', 'From': 'Od', 'Light or dark': 'Světlý nebo tmavý', 'Dark': 'Tmavý', 'Colour': 'Barva',
  'Automatic follows your phone.': 'Automaticky podle telefonu.', 'Language': 'Jazyk',
  'Violet': 'Fialová', 'Blue': 'Modrá', 'Teal': 'Tyrkysová', 'Green': 'Zelená', 'Orange': 'Oranžová', 'Pink': 'Růžová', 'Graphite': 'Grafitová',
  'Export backup': 'Exportovat zálohu', 'Import backup': 'Importovat zálohu', 'Erase all data': 'Smazat všechna data', 'Tap again to erase everything': 'Klepněte znovu pro smazání všeho',
  'Reload latest version': 'Načíst nejnovější verzi', 'Version': 'Verze', 'checking for updates…': 'hledám aktualizace…', 'up to date': 'aktuální',
  'Extra time for every trip (min)': 'Rezerva na každou cestu (min)', 'Plan it every day': 'Plánovat každý den', 'How long': 'Jak dlouho', 'Earliest': 'Nejdříve',
  'Ideal': 'Ideálně', 'Latest': 'Nejpozději', 'Delete this meal': 'Smazat toto jídlo', '+ Add a meal': '+ Přidat jídlo', 'No meals planned.': 'Žádná jídla.',
  'Breakfast': 'Snídaně', 'Lunch': 'Oběd', 'Dinner': 'Večeře', 'Snack': 'Svačina', 'Off': 'Vypnuto',
  'Ideal is when the planner aims for. It never goes before Earliest or after Latest.': 'Ideální čas, na který plánovač míří. Nikdy ne dřív než Nejdříve ani později než Nejpozději.',
  'Answers you give to “Where is…?” are remembered here.': 'Odpovědi na „Kde je…?“ se pamatují tady.', 'Stored only on this phone.': 'Uloženo jen v tomto telefonu.',
  'Not connected yet.': 'Zatím nepřipojeno.', 'Set up (one time, about 5 minutes)': 'Nastavení (jednou, asi 5 minut)', 'Calendar links': 'Odkazy na kalendáře',
  '+ Add calendar link': '+ Přidat odkaz na kalendář', 'Sync now': 'Synchronizovat', 'Other ways to add events': 'Další způsoby přidání událostí',
  '+ Add an event manually': '+ Přidat událost ručně', 'Import events from clipboard': 'Importovat události ze schránky', 'Copy relay code': 'Kopírovat kód relay', 'Show code': 'Zobrazit kód',
  'API key': 'Klíč API', 'Test key': 'Otestovat klíč', 'Testing…': 'Testuji…', 'How to get a free key (~5 min)': 'Jak získat klíč zdarma (~5 min)',
  'A time pillow: you arrive this much early everywhere. Add more for a single trip in its sheet.': 'Časová rezerva: všude dorazíte o tolik dříve. U jednotlivé cesty můžete přidat víc.',
  'Kept free before your first trip of the day. If you have to leave early, the plan tells you when to wake up. Breakfast can happen in it.': 'Volný čas před první cestou dne. Pokud musíte vyrazit brzy, plán řekne, kdy vstát. Může zahrnout snídani.',
  'If your task list has less fun than this, the planner keeps some time free for something you enjoy. 0 turns it off.': 'Pokud je v úkolech méně zábavy, plánovač nechá volný čas na něco, co vás baví. 0 vypíná.',
  '+ Add transfer point': '+ Přidat přestupní bod', 'Save as a transfer point': 'Uložit jako přestupní bod',
  // toasts
  'Moved. Change it again any time.': 'Přesunuto. Kdykoli to můžete změnit.', 'Backup restored': 'Záloha obnovena', 'That file is not a valid backup': 'Tento soubor není platná záloha',
  'Set your home address in Settings first': 'Nejdřív nastavte adresu domova v Nastavení', 'Type an address first': 'Nejdřív napište adresu', 'Type an address': 'Napište adresu',
  'Paste a key first': 'Nejdřív vložte klíč', 'No events found in that text': 'V textu nebyly nalezeny žádné události', 'No extra time': 'Bez rezervy',
  'Updating…': 'Aktualizuji…', 'Nothing to undo': 'Není co vrátit', 'Wake up at': 'Vstávejte v', 'Clear': 'Vymazat', 'Only iCloud calendars can be shared this way (not “On My iPhone” ones). Anyone who has a public link can see that calendar, so keep the links to yourself; they are stored only on this phone.': 'Takto lze sdílet jen kalendáře na iCloudu (ne ty „Na mém iPhonu“). Kdo má veřejný odkaz, kalendář uvidí, takže odkazy nikomu nedávejte; ukládají se jen v tomto telefonu.', "won't make it": 'nestihne se', 'No events yet': 'Zatím žádné události', 'By (optional)': 'Do (nepovinné)', 'Place': 'Místo',
  "Demanding tasks get a longer break after them and aren't planned back to back.": 'Po náročných úkolech je delší pauza a neplánují se hned za sebou.', 'Task added': 'Úkol přidán', 'Habit added': 'Návyk přidán', 'Task paused': 'Úkol pozastaven', 'Planning…': 'Plánuji…', 'Syncing Apple Calendar…': 'Synchronizuji Apple Kalendář…', 'Quick check-in': 'Rychlá kontrola',
  "What happened with these? Then I'll plan the rest of your day.": 'Co se s tímhle stalo? Pak naplánuji zbytek dne.', 'Still on it': 'Pořád na tom dělám', 'Partly': 'Částečně',
  'No events today — planning tasks & meals': 'Dnes žádné události — plánuji úkoly a jídla', 'needs replan': 'potřebuje přeplánovat', 'deadline': 'termín', 'not today': 'dnes ne',
  'More of your tasks fit today': 'Dnes se vejde víc úkolů', 'Free up time (skip or move something), make the task shorter, or move the deadline.': 'Uvolněte čas (něco vynechte nebo přesuňte), zkraťte úkol, nebo posuňte termín.',
  'planner only': 'jen v plánovači', 'partly done': 'částečně hotovo', "Yes, that's right": 'Ano, správně', 'this event': 'tuto událost', 'Not done': 'Nehotovo', 'Not eaten': 'Nesnědeno',
  'Unknown': 'Neznámé', 'from your calendar': 'z kalendáře', 'edited in planner': 'upraveno v plánovači', 'Back to the day': 'Zpět na den', "I'm going after all": 'Nakonec půjdu',
  'only in the planner, your calendar stays as it is': 'jen v plánovači, kalendář zůstane, jak je', "There's no free time for it this day.": 'Tento den na to není volný čas.',
  "There's no free time for it in the next days.": 'V příštích dnech na to není volný čas.', 'daily': 'denně', 'spread over days': 'rozloženo do více dní', 'blocked': 'blokováno',
  'over several days': 'na více dní', 'in one go': 'najednou', 'Let the planner decide': 'Ať rozhodne plánovač', "Split only when it doesn't fit in one go": 'Rozdělit, jen když se nevejde najednou',
  'In pieces': 'Po částech', 'Each at least 15 minutes': 'Každá aspoň 15 minut', 'A bit every day': 'Trochu každý den', 'Spread evenly until the deadline': 'Rovnoměrně až do termínu',
  '1 hour a day': '1 hodinu denně', "I'll bring them": 'Vezmu je s sebou', "I'll bring it": 'Vezmu ji s sebou', 'Mark as something you can carry': 'Označit jako přenosné',
  "Don't need them": 'Nepotřebuji je', "Don't need it": 'Nepotřebuji ji', 'Tell me more': 'Upřesnit', 'All set?': 'Je to tak?', 'Details': 'Podrobnosti', 'New': 'Nové', 'e.g. Stretch': 'např. Protáhnout se',
  "Hard tasks get a longer break after them and aren't planned back to back. Auto: 1h 30m or longer counts as hard, 15 min or less as light.": 'Po náročných úkolech je delší pauza a neplánují se hned za sebou. Automaticky: 1 h 30 min a víc je náročné, 15 min a méně lehké.',
  "Hints, not rules: the planner tries to follow them but plans it anyway when they don't fit.": 'Tipy, ne pravidla: plánovač se jimi snaží řídit, ale když to nejde, naplánuje to i tak.',
  "Never planned before it. If it isn't planned that day, this waits.": 'Nikdy se neplánuje před tím. Pokud to ten den naplánované není, tohle počká.',
  "A place you won't be at anyway gets a trip planned into your day, on the way somewhere if possible.": 'Na místo, kde stejně nebudete, se naplánuje cesta, pokud možno po cestě jinam.',
  "Not planned until it's unblocked: by you, at a date and time, or once another task is done (then it can follow right after it).": 'Neplánuje se, dokud se neodblokuje: vámi, k datu a času, nebo po dokončení jiného úkolu (pak může hned navázat).',
  'At the top of my order': 'Na začátku mého pořadí', 'Make it a one-off task': 'Udělat z toho jednorázový úkol', 'Unnamed': 'Bez názvu', 'Place and items': 'Místo a věci',
  'Add items in the Items tab': 'Přidejte věci na kartě Věci', 'Sync problem': 'Problém se synchronizací', 'No home address': 'Bez adresy domova', 'car': 'auto', 'no car': 'bez auta',
  'live traffic': 'aktuální doprava', 'Not synced yet.': 'Zatím nesynchronizováno.', 'E.g. the train station or P+R where you park and continue by public transport.': 'Např. nádraží nebo P+R, kde zaparkujete a pokračujete hromadnou dopravou.',
  "offline, can't check": 'offline, nelze ověřit', 'Add event': 'Přidat událost', 'Edit in planner': 'Upravit v plánovači', 'Type a station or address first': 'Nejdřív napište stanici nebo adresu',
  "Tell the planner where you'll be from a certain time. It plans the trip there and fits tasks to that place. Nothing is added to your calendar.": 'Řekněte plánovači, kde budete od určitého času. Naplánuje cestu a přizpůsobí úkoly místu. Do kalendáře se nic nepřidá.',
  'Clipboard not available — allow paste when asked': 'Schránka není dostupná — povolte vložení, až se zeptá', 'At home and portable unless you change it.': 'Doma a přenosné, dokud to nezměníte.',
  'Copy failed — select the text manually': 'Kopírování selhalo — označte text ručně', 'Type a place or address': 'Napište místo nebo adresu',
  'Add the relay address and at least one calendar link first': 'Nejdřív přidejte adresu relay a aspoň jeden odkaz na kalendář', 'Deleted': 'Smazáno',
  'Sideways: another day': 'Do strany: jiný den', 'Up or down to change the time': 'Nahoru nebo dolů: jiný čas', "Can't move into the past": 'Nelze přesunout do minulosti',
  'Finding your location…': 'Zjišťuji polohu…', 'Current location': 'Aktuální poloha', 'Leave now': 'Vyrazte teď', 'Travel home…': 'Cesta domů…', 'Fitting tasks…': 'Skládám úkoly…',
  'only at home': 'jen doma', 'no time': 'bez času', 'another task': 'jiný úkol', 'something': 'něco', 'Trolleybus': 'Trolejbus', 'Ferry': 'Přívoz', 'Cable car': 'Lanovka', 'Funicular': 'Lanová dráha', 'Suggested bedtime': 'Doporučená večerka', 'Go to bed by': 'Jděte spát do', 'Sleep I need (hours)': 'Potřebuji spát (hodin)',
  'Used when you have to get up earlier than usual: the evening before ends in time, with a suggested bedtime.': 'Použije se, když musíte vstávat dřív než obvykle: večer předtím skončí včas a dostanete doporučenou večerku.', '1. Your home address': '1. Adresa domova', '2. Connect your Apple Calendar (one-time setup) in': '2. Připojte Apple Kalendář (jednorázově) v',
  '3. Optional: add a Google Maps key in Settings for live traffic & transit times (otherwise rough estimates).': '3. Volitelně: přidejte klíč Google Maps v Nastavení pro aktuální dopravu a spoje (jinak hrubý odhad).',
  '4. Add your tasks in the': '4. Přidejte úkoly na kartě', 'tab, then tap': 'a pak klepněte na', 'Go to': 'Jděte na', 'Address': 'Adresa',
  'APIs & Services → Library → enable': 'APIs & Services → Library → zapněte', 'Credentials → Create credentials →': 'Credentials → Create credentials →',
  'Edit the key → Application restrictions:': 'Upravte klíč → Application restrictions:', 'API restrictions:': 'API restrictions:', 'earlier than usual to get ready': 'dřív než obvykle, abyste se stihli připravit', 'Style': 'Styl', 'Minimal': 'Minimalistický', 'Tinted': 'Tónovaný', 'Paper': 'Papír', 'Contrast': 'Kontrastní', 'Undone': 'Vráceno',
  // more, found while walking through the app in Czech
  'Where:': 'Kde:', 'Eat meals': 'Jíst', 'Do tasks': 'Dělat úkoly', 'Skip this event': 'Vynechat tuto událost', '✓ Done': '✓ Hotovo', '✓ Eaten': '✓ Snědeno',
  'Edit task…': 'Upravit úkol…', 'Errands': 'Pochůzky', 'Work': 'Práce', 'Personal': 'Osobní', 'Several days': 'Více dní', 'Early meeting': 'Brzká schůzka',
  'Can be done during': 'Lze dělat během', 'After a task, habit or meal': 'Po úkolu, návyku nebo jídle', 'Around an event': 'Kolem události',
  'Move to top of my order': 'Přesunout na začátek mého pořadí', 'Make it a habit': 'Udělat z toho návyk', 'Kept at': 'Uloženo v', 'I can take it': 'Můžu ji vzít s sebou',
  'Not connected': 'Nepřipojeno', 'None yet': 'Zatím nic', 'Export or restore': 'Export nebo obnovení', 'added manually': 'přidáno ručně', 'anything': 'cokoli',
  'Create your relay': 'Vytvořte si relay', '(lets this app read your calendar link). Go to': '(umožní aplikaci číst odkaz na kalendář). Jděte na',
  'and sign up for free. Open': 'a zdarma se zaregistrujte. Otevřete', ', name it e.g.': ', pojmenujte ho např.', '. Then': '. Pak',
  ', replace everything with the code below and press': ', vše nahraďte kódem níže a stiskněte', 'again.': 'znovu.',
  "Paste the worker's address (looks like": 'Vložte adresu workeru (vypadá jako', 'On your iPhone open the': 'Na iPhonu otevřete', 'app →': 'aplikaci →',
  'Calendar': 'Kalendář', 'Calendars': 'Kalendáře', '→ tap': '→ klepněte na', 'next to a calendar → turn on': 'u kalendáře → zapněte',
  'Public Calendar': 'Veřejný kalendář', 'Share Link…': 'Sdílet odkaz…', '. Paste it below. Repeat for every calendar you want planned.': '. Vložte ho níže. Opakujte pro každý kalendář, který chcete plánovat.',
  'Car + public transport': 'Auto + hromadná doprava', 'Transfer points': 'Přestupní body', 'Google Maps API key': 'Klíč Google Maps API',
  ', create a project and add a billing account (the monthly free tier easily covers personal use).': ', vytvořte projekt a přidejte fakturační účet (měsíční bezplatný limit na osobní použití bohatě stačí).',
  '→ add': '→ přidejte',
  'e.g. Call the bank': 'např. Zavolat do banky', 'How long does it take?': 'Jak dlouho to trvá?', 'Where can you do it?': 'Kde to můžete udělat?',
  'Planned first, as early as possible': 'Plánuje se první, co nejdříve', 'Only when there is time left': 'Jen když zbude čas', 'Is there a deadline?': 'Je tu termín?',
  'Other date': 'Jiné datum', 'Do you need anything for it?': 'Potřebujete k tomu něco?', 'Nothing needed': 'Nic není potřeba',
  'Preferred time and days': 'Preferovaný čas a dny', 'Only between certain times': 'Jen mezi určitými časy', 'Only on certain days': 'Jen v určité dny',
  'After something': 'Po něčem', 'Before something': 'Před něčím', 'Before or after an event': 'Před nebo po události', 'Can be done during something': 'Dá se dělat během něčeho',
  'Blocked for now': 'Zatím blokováno', 'How demanding it is': 'Jak je to náročné', 'Task paused': 'Úkol pozastaven', 'Habit paused': 'Návyk pozastaven',
  'Continue': 'Pokračovat', 'When does it happen?': 'Kdy se to děje?', 'only.': 'pouze.', 'Street, city': 'Ulice, město',
  'Paste it above. It gives live traffic for car trips and real timetables for public transport.': 'Vložte ho výše. Získáte aktuální dopravu pro cesty autem a skutečné jízdní řády hromadné dopravy.',
};

const DAYS = { Mon: 'po', Tue: 'út', Wed: 'st', Thu: 'čt', Fri: 'pá', Sat: 'so', Sun: 'ne' };
const WD2 = { Mo: 'po', Tu: 'út', We: 'st', Th: 'čt', Fr: 'pá', Sa: 'so', Su: 'ne' };
const tdur = s => s.replace(/(\d+)h (\d+)m\b/g, '$1 h $2 min').replace(/(\d+)h\b/g, '$1 h');
const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
const RX = [
  [/^For (\d+) tasks?( · .+)?$/, (m, n, rest) => `Pro: ${n} ${+n === 1 ? 'úkol' : +n < 5 ? 'úkoly' : 'úkolů'}${rest || ''}`],
  [/^Any (.+) task$/, (m, c) => `Jakýkoli úkol: ${CS[c] || c}`],
  // details of a task: "ideally morning or evening", "ideally weekdays", "ideally Mo We", "from 9:00", "by 12:00", "on Friday", "blocked until Tomorrow 9:00"
  [/^ideally ((?:morning|midday|afternoon|evening)(?: or (?:morning|midday|afternoon|evening))*)$/, (m, l) => 'ideálně ' + l.split(' or ').map(w => ({ morning: 'ráno', midday: 'v poledne', afternoon: 'odpoledne', evening: 'večer' })[w]).join(' nebo ')],
  [/^ideally (weekdays|weekends)$/, (m, w) => w === 'weekdays' ? 'ideálně v pracovní dny' : 'ideálně o víkendech'],
  [/^ideally ((?:(?:Mo|Tu|We|Th|Fr|Sa|Su) ?)+)$/, (m, d) => 'ideálně ' + d.trim().split(' ').map(x => WD2[x]).join(' ')],
  [/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su) ?)+)$/, (m, d) => d.trim().split(' ').map(x => WD2[x]).join(' ')],
  [/^from (\d{1,2}:\d{2})$/, (m, t) => 'od ' + t], [/^by (\d{1,2}:\d{2})$/, (m, t) => 'do ' + t],
  [/^on (Today|Tomorrow|.+)$/, (m, d) => 'jen ' + (d === 'Today' ? 'dnes' : d === 'Tomorrow' ? 'zítra' : lc(d))],
  [/^blocked until (Today|Tomorrow|[^ ]+(?: [^ ]+)*?)( \d{1,2}:\d{2})?$/, (m, d, t) => 'blokováno do ' + (d === 'Today' ? 'dneška' : d === 'Tomorrow' ? 'zítřka' : lc(d)) + (t || '')],
  [/^(\d+) deadlines will be missed$/, (m, n) => +n < 5 ? `${n} termíny nebudou splněny` : `${n} termínů nebude splněno`],
  [/^(\d+) events? in your calendar$/, (m, n) => `${n} ${+n === 1 ? 'událost' : +n < 5 ? 'události' : 'událostí'} v kalendáři`],
  [/^(\d+) events? today$/, (m, n) => `dnes ${n} ${+n === 1 ? 'událost' : +n < 5 ? 'události' : 'událostí'}`],
  [/^(\d+h(?: \d+m)?|\d+ min) from (\d{1,2}:\d{2})$/, (m, d, t) => `${tdur(d)} od ${t}`],
  [/^(\d+) events? imported$/, (m, n) => `Importováno: ${n}`],
  [/^(\d+) (tasks|habits) added$/, (m, n, k) => `Přidáno ${k === 'tasks' ? 'úkolů' : 'návyků'}: ${n}`],
  [/^(\d+) tasks?$/, (m, n) => `${n} ${+n === 1 ? 'úkol' : +n < 5 ? 'úkoly' : 'úkolů'}`],
  [/^(\d+) calendars?$/, (m, n) => `${n} ${+n === 1 ? 'kalendář' : +n < 5 ? 'kalendáře' : 'kalendářů'}`],
  [/^(Bus|Tram|Metro|Train|Trolleybus|Ferry|Cable car|Funicular)\b(.*)$/, (m, k, r) => CS[k] + r.replace('(towards ', '(směr ')],
  [/^tomorrow starts at (\d{1,2}:\d{2})$/, 'zítra vstáváte v $1'],
  [/^from (today|tomorrow|yesterday)$/, (m, d) => ({ today: 'z dneška', tomorrow: 'ze zítřka', yesterday: 'ze včerejška' })[d]],
  [/^(Car|Walk|Bike|Public transport) about (.+) \(rough estimate\)$/, (m, k, a) => `${{ Car: 'Autem', Walk: 'Pěšky', Bike: 'Na kole', 'Public transport': 'Hromadnou dopravou' }[k]} asi ${tdur(a)} (hrubý odhad)`],
  [/^and (\d+) more$/, 'a dalších $1'],
  [/^Skip (.+) today$/, (m, a) => 'Dnes vynechat ' + (CS[a.charAt(0).toUpperCase() + a.slice(1)] || a).toLowerCase()],
  [/^(Later|Blocked|Done) \((\d+)\)$/, (m, a, n) => `${CS[a]} (${n})`],
  [/^blocked until (.+)$/, 'blokováno do $1'], [/^after “(.+)”$/, 'po „$1“'],
  [/^(\d+) min\/day$/, '$1 min/den'], [/^(\d+)h\/day$/, '$1 h/den'],
  [/^Ideally after: (.+)$/, (m, a) => 'Ideálně po: ' + (CS[a] || a)], [/^Only after: (.+)$/, (m, a) => 'Jen po: ' + (CS[a] || a)],
  [/^Any (.+) task$/, (m, a) => 'Jakýkoli úkol: ' + (CS[a] || a)], [/^Alongside: (.+)$/, (m, a) => 'Souběžně: ' + (CS[a] || a)],
  [/^For (.+)$/, (m, a) => 'Pro: ' + (CS[a] || a)],
  [/^(\d{1,2}:\d{2})–(\d{1,2}:\d{2}) · get ready (\d+) min$/, '$1–$2 · příprava $3 min'],
  [/^(\d+) min between tasks · default task (\d+) min$/, '$1 min mezi úkoly · výchozí úkol $2 min'],
  [/^How to get there · leave (\d{1,2}:\d{2})$/, 'Jak se tam dostat · odjezd $1'],
  [/^During “(.+)” I can also$/, 'Během „$1“ můžu také'],
  [/^(.+) left in total$/, (m, a) => 'celkem zbývá ' + tdur(a)],
  [/^(.+) can start \((.+) done\)$/, '$1 může začít ($2 hotovo)'], [/^(.+) unblocked$/, '$1 odblokováno'],
  [/^(“.+”.*) and (“.+”.*)$/, '$1 a $2'],
  [/^Version (\d[\d.]*)$/, 'Verze $1'],
  [/^Leave (\d{1,2}:\d{2})$/, 'Odjezd $1'],
  [/^Leave (\d{1,2}:\d{2}), arrive (\d{1,2}:\d{2})$/, 'Odjezd $1, příjezd $2'],
  [/^Your route · leave (\d{1,2}:\d{2})$/, 'Vaše trasa · odjezd $1'],
  [/^Car (.+)$/, (m, a) => 'Autem ' + tdur(a)], [/^Drive (\d.*)$/, (m, a) => 'Autem ' + tdur(a)], [/^Walk (.+)$/, (m, a) => 'Pěšky ' + tdur(a)], [/^Bike (.+)$/, (m, a) => 'Na kole ' + tdur(a)],
  [/^Public transport (.+)$/, (m, a) => 'Hromadnou dopravou ' + tdur(a)],
  [/^Drive (.+) \(with current traffic\)$/, (m, a) => `Autem ${tdur(a)} (podle aktuální dopravy)`],
  [/^(Car|Walk|Bike|Public transport) about (.+) \(rough estimate\)$/, (m, k, a) => `${{ Car: 'Autem', Walk: 'Pěšky', Bike: 'Na kole', 'Public transport': 'Hromadnou dopravou' }[k]} asi ${tdur(a)} (hrubý odhad)`],
  [/^To (.+)$/, '→ $1'],
  [/^Now · (.+) left$/, (m, a) => `Teď · zbývá ${tdur(a)}`],
  [/^~(\d+) min late$/, '~$1 min pozdě'],
  [/^Bring (.+)$/, (m, a) => 'Vzít s sebou: ' + a.replace(/ and /g, ' a ')],
  [/^(\d+) to do$/, '$1 k udělání'],
  [/^(\d+) of (\d+) done today$/, 'dnes hotovo $1 z $2'],
  [/^(\d+) items?$/, '$1 věcí'],
  [/^(\d+) events?$/, (m, n) => `${n} ${+n === 1 ? 'událost' : +n < 5 ? 'události' : 'událostí'}`],
  [/^tasks (.+)$/, (m, a) => 'úkoly ' + tdur(a)], [/^free (.+)$/, (m, a) => 'volno ' + tdur(a)],
  [/^(\d+) didn't fit$/, '$1 se nevešlo'],
  [/^Free · (.+)$/, (m, a) => 'Volno · ' + tdur(a)],
  [/^Break · (.+)$/, (m, a) => 'Pauza · ' + tdur(a)],
  [/^Break$/, 'Pauza'],
  [/^(.+) until (\d{1,2}:\d{2})$/, (m, a, t) => `${CS[a] || a} do ${t}`],
  [/^(\d+h|\d+h \d+m) before you leave$/, (m, a) => `${tdur(a)} před odchodem`],
  [/^(\d+ min) before you leave$/, '$1 před odchodem'],
  [/^Planned (\d{1,2}:\d{2})$/, 'Naplánováno $1'],
  [/^Planned (\d{1,2}:\d{2}) · from (.+)$/, (m, t, f) => `Naplánováno ${t} · z: ${CS[f] || f}`],
  [/^from ([^·]+)$/, (m, a) => 'z: ' + (CS[a] || a)],
  [/^Planned (today|tomorrow|.+) (\d{1,2}:\d{2})–(\d{1,2}:\d{2})(.*)$/, (m, d, a, b, rest) => `Naplánováno ${({ today: 'dnes', tomorrow: 'zítra' })[d] || d} ${a}–${b}${rest.replace(/today/g, 'dnes').replace(/tomorrow/g, 'zítra')}`],
  [/^Where is “(.+)”\?$/, 'Kde je „$1“?'],
  [/^Add as a possible place for “(.+)”$/, 'Přidat jako možné místo pro „$1“'],
  [/^Leave it out (today|tomorrow|on .+)$/, (m, d) => 'Vynechat ' + ({ today: 'dnes', tomorrow: 'zítra' }[d] || d.replace(/^on /, 'v '))],
  [/^Left out until (.+) · tap to undo$/, (m, d) => `Vynecháno do ${CS[d.charAt(0).toUpperCase() + d.slice(1)]?.toLowerCase() || d} · klepnutím vrátíte`],
  [/^Leaving (\d+) min earlier$/, 'Odjezd o $1 min dříve'],
  [/^around (\d{1,2}:\d{2}) · (.+)$/, (m, t, d) => `kolem ${t} · ${tdur(d)}`],
  [/^“(.+)” deleted$/, '„$1“ smazáno'],
  [/^Every time for “(.+)”$/, 'Pokaždé pro „$1“'],
  [/^Reset to my default \((.+)\)$/, (m, a) => `Zpět na výchozí (${CS[a] || a})`],
  [/^Version (.+) is available$/, 'Je dostupná verze $1'],
  [/^due (today|tomorrow)(.*)$/, (m, d, r) => `termín ${({ today: 'dnes', tomorrow: 'zítra' })[d]}${r}`],
  [/^due (.+)$/, 'termín $1'],
  [/^in (\d+) days$/, 'za $1 dní'],
  [/^(\d+) min$/, '$1 min'],
  [/^(\d+)h (\d+)m$/, '$1 h $2 min'], [/^(\d+)h$/, '$1 h'],
  [/^part (\d+)$/, 'část $1'], [/^during (.+)$/, (m, a) => 'během ' + (CS[a] || a)],
  [/^\+(\d+) min$/, '+$1 min'],
  [/^(\d+) min left$/, 'zbývá $1 min'],
  [/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b(.*)$/, (m, d, r) => DAYS[d] + r],
  [/^Plan (tomorrow|.+)$/, (m, d) => 'Naplánovat ' + (d === 'tomorrow' ? 'zítřek' : d)],
  [/^(.+) isn't planned yet$/, (m, d) => `${CS[d] || d} ještě není naplánován`],
];

// Sentences with something inserted: {} in the English matches anything, {1}, {2}... put it back.
// Inserted pieces are translated too when they're known words (meal names, today/tomorrow, durations).
const DAYW = { today: 'dnes', tomorrow: 'zítra', yesterday: 'včera' };
const word = x => CS[x] ?? DAYW[x] ?? (CS[x.charAt(0).toUpperCase() + x.slice(1)] != null && /^[a-z]/.test(x) ? CS[x.charAt(0).toUpperCase() + x.slice(1)].toLowerCase() : null);
const sub = x => word(x) ?? (/^\d+h( \d+m)?$/.test(x) ? tdur(x) : null) ?? one(x) ?? x.replace(/ and /g, ' a ');
const escRe = x => x.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const PT = Object.entries({
  "{}'s plan still shows the old version": 'Plán ještě ukazuje starou verzi',
  "{} aren't at {}": '{1} nejsou tady: {2}', "{} isn't at {}": '{1} není tady: {2}', 'needs {}': 'potřebuje: {1}', 'only {}–{}': 'jen {1}–{2}',
 'Directions to {}': 'Navigovat do: {1}', 'Directions from {}': 'Navigovat z: {1}', 'via {}': 'přes: {1}', 'Kept at {}': 'Uloženo: {1}', '{} remembered': 'zapamatováno: {1}',
  'after “{}”': 'po „{1}“', 'after {}': 'po: {1}', 'before {}': 'před: {1}', '{} added': '{1} přidán', '{} paused': '{1} pozastaven',
  '{} about {} (rough estimate)': '{1} asi {2} (hrubý odhad)', 'HTTP {}': 'HTTP {1}',
  'Suggested bedtime · up at {} tomorrow': 'Doporučená večerka · zítra vstáváte v {1}',
  'Calendar sync failed: {}': 'Synchronizace kalendáře selhala: {1}', 'Planning failed: {}': 'Plánování selhalo: {1}',
  '{} more of your tasks fit today': 'Dnes se vejde o {1} víc úkolů',
  'deadline passed: {}, {} left': 'termín vypršel: {1}, zbývá {2}', "{} doesn't fit before {}": '{1} se nevejde do termínu {2}',
  'Bring {} with you today': 'Dnes si vezměte: {1}', 'Where is “{}” today?': 'Kde je dnes „{1}“?',
  "Can't find “{}” on the map": 'Nemůžu najít „{1}“ na mapě', '“{}” — the place I found is ~{} away. Is that right?': '„{1}“ — nalezené místo je ~{2} daleko. Je to správně?',
  'Is “{}” the right place?': 'Je „{1}“ správné místo?', 'Can you do “{}” during “{}”?': 'Můžete dělat „{1}“ během „{2}“?',
  'about {} min there by public transport': 'asi {1} min tam hromadnou dopravou',
  'No free time for {}. Can you eat during “{}”?': 'Na jídlo ({1}) není volný čas. Můžete jíst během „{2}“?',
  'Are you taking your {} with you today?': 'Berete si dnes s sebou: {1}?',
  "Some tasks need it, and you'll have about {} free away from home.": 'Potřebují ji některé úkoly a mimo domov budete mít asi {1} volna.',
  "You can't make “{}” on time": 'Na „{1}“ to nestihnete včas',
  'Travel takes {} min but “{}” ends {} min before — ~{} min late.': 'Cesta trvá {1} min, ale „{2}“ končí jen {3} min předem — ~{4} min zpoždění.',
  'Yes, always during “{}”': 'Ano, vždy během „{1}“', 'Yes, any task during “{}”': 'Ano, jakýkoli úkol během „{1}“',
  'Travel takes {} min but “{}” ends {} min before, so about {} min late.': 'Cesta trvá {1} min, ale „{2}“ končí jen {3} min předem, takže asi {4} min zpoždění.', '“{}” {} and “{}” {}': '„{1}“ {2} a „{3}“ {4}',
  'Leave “{}” early': 'Odejít z „{1}“ dřív', '{} instead (arrive {})': '{1} místo toho (příjezd {2})', 'Skip “{}”': 'Vynechat „{1}“',
  'Undo the move (back to {})': 'Vrátit přesun (zpět na {1})', 'Back to calendar version ({})': 'Zpět na verzi z kalendáře ({1})',
  'Possible places for “{}” (I ask each day)': 'Možná místa pro „{1}“ (ptám se každý den)', 'Possible places for “{}”': 'Možná místa pro „{1}“',
  'Move “{}”': 'Přesunout „{1}“', 'Arrive this much earlier. On top of your usual {} min for every trip (Settings).': 'Dorazíte o tolik dřív. Navíc k obvyklým {1} min u každé cesty (Nastavení).',
  '{}× daily': '{1}× denně', 'today {}': 'dnes {1}', 'tomorrow {}': 'zítra {1}', 'after waking up': 'po probuzení', 'before bed': 'před spaním', 'arriving home': 'po příchodu domů', 'weekdays': 'pracovní dny', 'Something else to do': 'Ještě něco udělat', 'In the plan': 'V plánu', 'Not in the plan': 'Mimo plán', 'left out this day': 'tento den vynecháno', 'this morning': 'ráno', 'around midday': 'kolem poledne', 'this afternoon': 'odpoledne', 'this evening': 'večer', 'Turn one off to leave it out of this day. Tap one to choose when this day.': 'Vypnutím ho z tohoto dne vynecháte. Klepnutím vyberete, kdy ho tento den udělat.', "Turn one on to do it this day: it's planned first, even if it would wait.": 'Zapnutím ho uděláte tento den: naplánuje se přednostně, i kdyby jinak počkal.', 'Anything': 'Cokoli', 'Any task in a category': 'Jakýkoli úkol v kategorii', 'How often?': 'Jak často?', 'How often': 'Jak často', 'Once a week': 'Jednou týdně', '2× a week': '2× týdně', '3× a week': '3× týdně', '4× a week': '4× týdně', '5× a week': '5× týdně', 'Every 2 weeks': 'Jednou za 2 týdny', 'Once a month': 'Jednou za měsíc', 'once a week': 'jednou týdně', '3× a week': '3× týdně', '4× a week': '4× týdně', '5× a week': '5× týdně', 'every 2 weeks': 'jednou za 2 týdny', 'once a month': 'jednou za měsíc', 'tomorrow': 'zítra', 'light': 'lehké', 'normal': 'normální', 'hard': 'náročné', 'today': 'dnes', 'No details': 'žádné', 'no': 'ne', 'Events': 'Události', 'Mo': 'po', 'Tu': 'út', 'We': 'st', 'Th': 'čt', 'Fr': 'pá', 'Sa': 'so', 'Su': 'ne', 'weekends': 'víkendy', 'only after {}': 'jen po: {1}', 'only before {}': 'jen před: {1}', 'ideally after {}': 'ideálně po: {1}', 'only at {}': 'jen v: {1}', 'ideally at {}': 'ideálně v: {1}',
  'New item “{}” added, see Items': 'Nová věc „{1}“ přidána, najdete ji ve Věcech', '{}/day': '{1}/den', 'waiting: {}': 'čeká se: {1}',
  'pieces of {}+ min': 'části od {1}+ min', '{} is a lot. How should it be done?': '{1} je hodně. Jak to udělat?',
  'They stay at {}.': 'Zůstávají tady: {1}.', 'It stays at {}.': 'Zůstává tady: {1}.', 'Do it at {}': 'Udělat to tady: {1}',
  '(originally {})': '(původně {1})', 'left out until {}': 'vynecháno do: {1}', 'set for {}': 'nastaveno na: {1}', 'Set for {} · tap to undo': 'Nastaveno na: {1} · klepnutím vrátíte',
  '{} (event)': '{1} (událost)', '{} (asks each day)': '{1} (ptá se každý den)', 'synced {}': 'synchronizováno {1}', 'Synced {}': 'Synchronizováno {1}',
  'Last sync problem: {}': 'Poslední problém se synchronizací: {1}', 'version {} is available': 'je dostupná verze {1}', 'Left out {}': 'Vynecháno {1}', 'planned from {}': 'naplánováno od: {1}',
  'Moved to {}': 'Přesunuto na: {1}', 'Synced with problems: {}': 'Synchronizováno s problémy: {1}', 'Sync failed: {}': 'Synchronizace selhala: {1}',
  'Key works, but route failed: {}': 'Klíč funguje, ale trasa selhala: {1}', 'Key works (Prague→Brno: {})': 'Klíč funguje (Praha→Brno: {1})',
  'Travel to {}…': 'Cesta do: {1}…', 'Google Maps: {} — using rough estimates.': 'Google Maps: {1} — používám hrubý odhad.', "Couldn't find “{}” on the map.": 'Nelze najít „{1}“ na mapě.',
  'No route found to {}.': 'Nenalezena trasa do: {1}.', 'Only about {} of sleep before this day. Go to bed earlier the night before?': 'Před tímto dnem jen asi {1} spánku. Jít večer předtím spát dřív?',
  "{}: no free time when that's possible today": '{1}: dnes není volno v čase, kdy to jde', "only after “{}”, which isn't planned today": 'jen po „{1}“, které dnes není naplánované',
  'waiting for “{}” to be done': 'čeká, až bude hotové „{1}“', 'overdue since {}': 'po termínu od: {1}', 'due {}: not enough free time before then': 'termín {1}: do té doby není dost volna',
  "only after {} that isn't planned today": 'jen po: {1}, které dnes není naplánované', 'not enough time for a trip to {} in its allowed time': 'na cestu do: {1} není v povoleném čase dost času',
  'Trip for {}…': 'Cesta kvůli: {1}…', "couldn't find “{}” on the map": 'nelze najít „{1}“ na mapě', 'no free time for a trip to {} and back': 'není volno na cestu do: {1} a zpět',
  'Back to {}': 'Zpět do: {1}', '{} first, then {}': 'nejdřív {1}, pak {2}', 'No time for {} where you can have it': 'Na jídlo ({1}) není čas tam, kde to jde',
  'No free time for {} in its window': 'Na jídlo ({1}) není volno v jeho čase', 'Park at {}': 'Parkování: {1}', 'Drive to {} ({})': 'Autem do: {1} ({2})',
  'Pick up your car at {}': 'Vyzvednout auto: {1}', 'Drive from {} ({})': 'Autem z: {1} ({2})', '{} unblocked': '{1} odblokováno',
}).sort((a, b) => b[0].replace(/\{\}/g, '').length - a[0].replace(/\{\}/g, '').length) // most specific first
  .map(([en, cs]) => {
    const quoted = en.split('{}').slice(0, -1).map((x, i) => x.endsWith('“')); // names in quotes are yours: keep them as typed
    return [new RegExp('^' + en.split('{}').map(escRe).join('(.+?)') + '$'), (m, ...g) => cs.replace(/\{(\d)\}/g, (_, n) => quoted[n - 1] ? g[n - 1] : sub(g[n - 1]))];
  });

function one(t) {
  if (CS[t] != null) return CS[t];
  for (const [re, f] of PT) if (re.test(t)) return t.replace(re, f);
  for (const [re, f] of RX) if (re.test(t)) return t.replace(re, f);
  // "· 30 min" / "30 min ·" pieces around tags
  const m = t.match(/^(·\s*)?(.+?)(\s*·)?$/);
  if (m && (m[1] || m[3])) { const r = one(m[2]); if (r != null) return (m[1] || '') + r + (m[3] || ''); }
  // lists of built-in names: "Breakfast, Lunch, Dinner"
  if (t.includes(', ')) { const parts = t.split(', '), out = parts.map(x => one(x)); if (out.some(x => x != null)) return out.map((x, i) => x ?? parts[i]).join(', '); }
  return null;
}
/** Translate one piece of text (keeps surrounding spaces). */
export function tr(s) {
  if (!s || lang() !== 'cs') return s;
  const t = s.trim(); if (!t || !/[A-Za-z]/.test(t)) return s;
  let r = one(t);
  // joined pieces ("Walk 5 min → Metro A → Walk 11 min", "ideally morning · hard"): one by one
  if (r == null && /( · | → )/.test(t)) { const parts = t.split(/( · | → )/); const out = parts.map((p, i) => i % 2 ? p : one(p) ?? p); if (out.some((x, i) => x !== parts[i])) r = out.join(''); }
  return r == null ? s : s.replace(t, r);
}
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
export function translateTree(root) {
  if (lang() !== 'cs' || !root) return;
  if (root.nodeType === 3) { const v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; return; }
  if (root.nodeType !== 1 || SKIP.has(root.tagName) || root.closest?.('[data-noi18n]')) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => n.nodeType === 1 ? (SKIP.has(n.tagName) || n.hasAttribute('data-noi18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT,
  });
  const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) { const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  for (const el of [root, ...root.querySelectorAll('[placeholder], [aria-label]')]) {
    for (const a of ['placeholder', 'aria-label']) { const v = el.getAttribute?.(a); if (v) { const t2 = tr(v); if (t2 !== v) el.setAttribute(a, t2); } }
  }
}
let obs = null;
/** Keep everything on screen translated as it changes. */
export function startI18n() {
  document.documentElement.lang = lang();
  translateTree(document.body);
  obs?.disconnect();
  if (lang() !== 'cs') return;
  obs = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'characterData') translateTree(m.target);
      else for (const n of m.addedNodes) translateTree(n);
    }
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
}
