// Builds the gallery grid from photos.json
const grid = document.querySelector('.photo-grid');

const GRID_SIZES = {
  normal: '(max-width: 900px) 50vw, 33vw',
  tall: '(max-width: 900px) 50vw, 33vw',
  wide: '(max-width: 540px) 50vw, (max-width: 900px) 100vw, 67vw',
};

function gridItem(photo, i) {
  const layout = photoLayout(photo);
  const srcset = photoSrcset(photo);
  const num = String(i + 1).padStart(2, '0');
  const modifier = layout === 'normal' ? '' : ` grid-item--${layout}`;
  return `
    <a href="${photoUrl(photo)}" class="grid-item${modifier}">
      <div class="grid-item__img-wrap">
        <picture>
          ${srcset ? `<source type="image/webp" srcset="${srcset}" sizes="${GRID_SIZES[layout]}" />` : ''}
          <img
            src="${escapeHtml(photo.src)}"
            alt="${escapeHtml(photo.alt || photo.title)}"
            width="${photo.width}"
            height="${photo.height}"
            loading="${i < 3 ? 'eager' : 'lazy'}"
            decoding="async"
          />
        </picture>
      </div>
      <div class="grid-item__overlay">
        <span class="grid-item__location">${escapeHtml(photo.title)}</span>
        <span class="grid-item__num">${num}</span>
      </div>
    </a>`;
}

loadPhotos()
  .then(photos => {
    grid.innerHTML = photos.length
      ? photos.map(gridItem).join('')
      : '<p class="gallery-empty">No photos yet.</p>';
  })
  .catch(() => {
    grid.innerHTML = '<p class="gallery-empty">Photos couldn’t be loaded.</p>';
  });
