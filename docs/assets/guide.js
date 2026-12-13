const toggle = document.querySelector('.chapters button')
toggle.hidden = false
toggle.addEventListener('click', () => {
  toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
})

const contents = document.querySelector('.contents')
const sections = [...document.querySelectorAll('article h2[id]')].map(heading => {
  const link = document.createElement('a')
  link.textContent = heading.textContent
  link.href = '#' + encodeURIComponent(heading.id)
  contents.append(link)
  return {heading, link}
})
contents.hidden = !sections.length

function highlightSection() {
  const current = sections.findLast(({heading}) => heading.getBoundingClientRect().top <= 130)
  for (const section of sections) {
    if (section === current) section.link.setAttribute('aria-current', 'location')
    else section.link.removeAttribute('aria-current')
  }
}
window.addEventListener('scroll', highlightSection, {passive: true})
highlightSection()
