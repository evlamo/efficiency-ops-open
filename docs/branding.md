# Making it look like your company

You can change the name, the logo, the color, the text in the browser tab and its icon. No code and no rebuild. The brand is used on the sign-in and invite pages, in the menu, in the browser tab, and on printed quotes and invoices.

## In the app

1. Sign in as an owner, then open **Settings**. The **Company** tab opens first.
2. Under **Brand**, type the company name.
3. Add a **Logo**: a wide PNG, JPEG or WebP picture. Without one, the company name is shown as text.
4. Add a **Logo for dark screens** only if the first one is hard to see on a dark background.
5. Pick the **Accent color**. It is used for buttons and links, and made a little lighter or darker where needed, so text stays readable in light and dark mode.
6. If you like, give the browser tab its own title and icon.
7. Press **Save**. The new look is there at once. To check it on paper, open a quote or an invoice.

## Before the first start

When you set this up for someone else, you can have the brand ready before anyone opens it.

1. Put the pictures in the data folder. Each can be at most about 200 KB.
2. In the same folder, make a file named `brand.json`:

   ```json
   {
     "name": "Bright Repairs",
     "color": "#0a7d55",
     "logo": "logo.png",
     "tabTitle": "Bright"
   }
   ```

   You can also give `logoDark` and `icon`. Each picture is given as the name of its file. The folder now looks like this:

   ```
   data/
     brand.json
     logo.png
   ```

3. Start the server with `npm start`.
4. Open the setup page. It already shows the brand, and the company you create there starts with it.

After that the file is no longer used: change the brand in Settings.

The `data` folder is never part of the code you share, so a client's brand stays out of a public copy.

## What stays

The About page keeps the MIT license notice, which the license asks for.
