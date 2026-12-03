// GitHub Pages exports need their own notice; Midom supplies its site-wide footer.
const hostname = window.location.hostname.toLowerCase();
const notice = document.getElementById('github-pages-copyright');
if (notice) notice.hidden = !hostname.endsWith('.github.io');
