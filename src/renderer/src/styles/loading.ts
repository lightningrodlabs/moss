import { css } from 'lit';

/** The loading dots for buttons, and color helper classes. */
export const loadingStyles = css`
  /* Loading dots for buttons */
  /* https://codepen.io/nzbin/pen/GGrXbp */

  .dot-carousel {
    position: relative;
    left: -9999px;
    width: 10px;
    height: 10px;
    border-radius: 5px;
    background-color: var(--carousel-color, #ffffff);
    color: var(--carousel-color, #ffffff);
    box-shadow:
      9984px 0 0 0 var(--carousel-color, #ffffff),
      9999px 0 0 0 var(--carousel-color, #ffffff),
      10014px 0 0 0 var(--carousel-color, #ffffff);
    animation: dot-carousel 1.5s infinite linear;
  }

  @keyframes dot-carousel {
    0% {
      box-shadow:
        9984px 0 0 -1px var(--carousel-color, #ffffff),
        9999px 0 0 1px var(--carousel-color, #ffffff),
        10014px 0 0 -1px var(--carousel-color, #ffffff);
    }
    50% {
      box-shadow:
        10014px 0 0 -1px var(--carousel-color, #ffffff),
        9984px 0 0 -1px var(--carousel-color, #ffffff),
        9999px 0 0 1px var(--carousel-color, #ffffff);
    }
    100% {
      box-shadow:
        9999px 0 0 1px var(--carousel-color, #ffffff),
        10014px 0 0 -1px var(--carousel-color, #ffffff),
        9984px 0 0 -1px var(--carousel-color, #ffffff);
    }
  }

  /* color classes */

  .bg-black {
    background-color: black;
  }
`;
