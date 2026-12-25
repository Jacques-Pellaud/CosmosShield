// Les templates dynamiques vivent dans src/*.js depuis le découpage
// phase 4 : Tailwind doit les scanner, sinon les classes utilisées
// uniquement en JS (ex. w-12 h-16 des couvertures) sont purgées.
module.exports = { content: ['./index.html', './src/**/*.js'], theme: { extend: {} }, plugins: [] };
