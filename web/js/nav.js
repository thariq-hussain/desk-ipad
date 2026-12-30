// Moving between pages, from anywhere in the app.
let impl = () => {};
export const setNav = (f) => { impl = f; };
export const go = (page) => impl(page);
