import { css } from 'lit';

/** Small layout helper classes. */
export const layoutStyles = css`
  .items-center {
    align-items: center;
  }

  .items-start {
    align-items: flex-start;
  }

  .items-end {
    align-items: flex-end;
  }

  .justify-center {
    justify-content: center;
  }

  .flex {
    display: flex;
  }

  .flex-1 {
    flex: 1;
  }

  .font-bold {
    font-weight: bold;
  }

  /* Invisible scrollbars */

  .invisible-scrollbars {
    -ms-overflow-style: none; /* IE and Edge */
    scrollbar-width: none; /* Firefox */
  }

  .invisible-scrollbars::-webkit-scrollbar {
    display: none;
  }
`;
