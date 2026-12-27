// ─── Guided workshop: the same steps, routes and team data as the full workshop ───
function simpleSteps(steps) {
 const copy = {
  join: [T('Poznajcie sprawę','Explore the case'), T('Wpiszcie nazwę zespołu. Przeczytajcie, dlaczego sklep zwrócił puszki.','Name your team and find out why the store returned the cans.')],
  cycle: [T('Zaplanujcie pracę','Plan your work'), T('Omówcie 6 etapów projektu. W każdym zapiszcie jeden wniosek.','Discuss the 6 project stages. Write one takeaway for each.')],
  task: [T('Ustalcie cel','Set your goals'), T('Jak często asystent powinien odpowiadać poprawnie? A kiedy powinien powiedzieć „nie wiem”?','Set targets for correct answers and for acknowledging missing information.')],
  data: [T('Wybierzcie foldery','Choose folders'), T('Znajdźcie aktualne instrukcje na dysku firmy.','Find current instructions on the company drive.')],
  demos: [T('Oceńcie odpowiedzi','Practise evaluating answers'), T('Nauczcie się rozpoznawać błędy asystenta. Omówcie 4 sytuacje, w których taki błąd może zaszkodzić.','Learn to spot mistakes. Discuss 4 risk scenarios.')],
  build: [T('Sprawdźcie pierwszą wersję','Try the first version'), T('Wybierzcie pliki, zostawcie proponowane ustawienia i zapiszcie wynik pierwszej próby.','Select files, keep the suggested settings and save your first result.')],
  iterate: [T('Porównajcie trzy wersje','Compare three versions'), T('W każdej próbie zmieńcie tylko jedną rzecz. Porównajcie błędy i wybierzcie wersję do czatu.','Change one thing per attempt. Compare mistakes and choose a version for the chat.')],
  risk: [T('Zaplanujcie pracę z asystentem','Plan how it will work'), T('Wybierzcie elementy asystenta. Podejmijcie 4 decyzje o jego użyciu w firmie.','Choose the parts of your assistant. Make 4 decisions about using it at work.')],
  deploy: [T('Sprawdźcie czat','Try the chat'), T('Zadajcie 3 własne pytania. Sprawdźcie źródła odpowiedzi.','Ask 3 questions of your own. Check the sources.')],
  report: [T('Podejmijcie decyzję','Make a decision'), T('Porównajcie wynik testu z celami. Zapiszcie decyzję i pobierzcie raport.','Compare the test result with your goals. Save your decision and download the report.')]
 };
 return steps.map(step => {
  const [label,hint] = copy[step.id];
  return {...step,label,hint};
 });
}

function simpleNext(step,state) {
 const index = id => state.steps.findIndex(s=>s.id===id)+1;
 const n = index(step.id);
 if(n < index(state.cur)) return T(`Wróćcie do kroku ${n}: ${step.label}`,`Return to step ${n}: ${step.label}`);
 if(step.id==='join') return step.go[0]==='rybex' ? T('Przeczytajcie wiadomość','Read the news') : T('Nazwijcie zespół','Name your team');
 if(step.id==='demos') return T('Dalej: ','Next: ')+(DEMO_SUBS().find(([key])=>key===step.go[1])?.[1]||step.label);
 return T('Dalej: ','Next: ')+step.label;
}

// Keep completion checks in PAGE_TASKS; only the wording changes here.
function simpleTasks(key,items,t) {
 if (!items) return null;
 if((key==='golive'||key==='deliver')&&!ragPickOk(t)&&!t.deploy?.done)
  return [[false,T('Wróćcie do laboratorium i wybierzcie wersję asystenta.','Return to the lab and choose an assistant version.')]];
 if(key==='deliver'&&!dpChatDone(t)&&!t.deploy?.done)
  return [[false,T('Najpierw sprawdźcie czat. Zadajcie 3 pytania i oceńcie pomoc w 4 sytuacjach.','Try the chat first. Ask 3 questions and rate the help in 4 situations.')]];
 const quiz = T('Odpowiedzcie na pytania na dole strony.','Answer the questions at the bottom of the page.');
 const copy = {
  home: [null,T('Otwórzcie wiadomość o zwrocie puszek. Jakich informacji szukali pracownicy?','Read about the returned cans. What did staff struggle to find out?')],
  brief: [T('Przeczytajcie notatkę kierownika. Pod nią wpiszcie dwa cele w procentach.','Read the manager’s memo. Enter two percentage targets below it.')],
  data: [T('Zaznaczcie foldery z aktualnymi procedurami i instrukcjami.','Select folders with current procedures and instructions.'), T('Kliknijcie „Sprawdźcie wybór folderów”. Poprawcie wybór według wskazówek.','Click “Check the folder choice”. Use the feedback to adjust your selection.')],
  'demos.life': [T('Na każdym z 6 etapów wybierzcie odpowiedź i zapiszcie jednym zdaniem, co ustaliliście. Potem kliknijcie „Następny etap”.','At each of the 6 stages, choose an answer, write a team takeaway and click “Next stage”.')],
  'demos.split': [T('Dla każdego z 3 pytań wskażcie pasujące fragmenty i najlepszą odpowiedź. Sprawdźcie wybór.','For each of the 3 questions, select matching passages and the best answer. Check your choices.'),T('Część pytań zostawcie na test końcowy. Zmieniajcie podział, aż zobaczycie zielony wynik.','Set aside some questions for the final test. Adjust the split until you get a green result.'),quiz],
  'demos.metr': [T('Przesuńcie jeden suwak i sprawdźcie, jak zmieniła się liczba błędów. Poszukajcie ustawień, przy których asystent rzadko zgaduje i nie pomija odpowiedzi.','Move one slider at a time. Look for fewer guesses and fewer missed answers.'),quiz],
  'demos.tok': [T('W polu „Tekst” wpiszcie pytanie o wgniecione puszki. Sprawdźcie, na ile części (tokenów) dzieli je model.','In “Text”, ask about dented cans. See how many pieces (tokens) the model reads.'),T('Zwiększajcie liczbę fragmentów (k). Kiedy kolejny fragment podnosi koszt, ale już nie poprawia odpowiedzi?','Increase the number of passages (k). When does cost rise without improving quality?'),T('Podajcie liczbę pracowników, pytań dziennie i dni pracy. Odczytajcie miesięczny koszt.','Enter staff count, daily questions and workdays. Read the monthly cost.'),quiz],
  'demos.rag': [T('Ułóżcie dwa ciągi: jak przygotować dokumenty i jak odpowiedzieć na pytanie. Odłóżcie zbędne klocki i kliknijcie „Sprawdźcie”.','Build two sequences: preparing documents and answering a question. Set unused blocks aside and click “Check”.'),quiz],
  'demos.risk': [T(`Przeczytajcie karty i na co najmniej 4 z 5 wybierzcie, co zrobi wasz zespół (gotowe: ${riskCount(t)}).`,`Read the cards and choose what your team would do on at least 4 of the 5 (done: ${riskCount(t)}).`)],
  arch: [T('Wybierzcie, skąd asystent pobierze dokumenty, jak je wykorzysta i gdzie pracownik zada pytanie.','Choose where documents come from, how the assistant uses them and where staff ask questions.'),T('Na dole strony odpowiedzcie na 4 pytania o użycie asystenta w firmie.','Answer the 4 questions at the bottom about using the assistant at work.')],
  golive: [T(`Zadajcie asystentowi w czacie ${DP_MIN_ASK} własne pytania (zadane: ${t.deploy?.asked||0}).`,`Ask the assistant ${DP_MIN_ASK} questions of your own in the chat (asked: ${t.deploy?.asked||0}).`),T('Porównajcie odpowiedzi z treścią dokumentów. Przy każdym z 4 problemów zaznaczcie, czy asystent pomógł.','Verify the answers against their sources. For each of the 4 problems, mark whether the assistant helped.')],
  deliver: [T('Uruchomcie test na 12 nowych pytaniach. Porównajcie wyniki z celami z kroku 3. Zapiszcie decyzję i uzasadnienie.','Run the test on 12 new questions. Compare results with your goals from step 3. Save your decision and reasons.'),T('Pobierzcie raport dla kierownika. Żeby kontynuować na innym komputerze, pobierzcie też plik zespołu.','Download the report for the manager. To continue elsewhere, also download your team file.')]
 };
 if(key==='brief') items[0][0]=simpleGoalReady(t);
 return items.map(([done,label],i)=>[done,copy[key]?.[i]||label]);
}
