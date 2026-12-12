import { renderFilm, texts, DUR } from './film.js';
const cv = document.getElementById('c'), g = cv.getContext('2d');
await Promise.all([400, 500, 600, 700].flatMap(w => [`${w} 40px Anuphan`, `${w} 40px JBMono`, `${w} 40px Anuphan`]).map(f => document.fonts.load(f, 'กขค abc 123')));
window.DUR = DUR;
window.EV = [];
window.TEXTS = texts;
window.render = t => renderFilm(g, t);
window.READY = true;
