Third-party notices
===================

The MIT licence of this repository covers the code. The mountain images in
src/AlmScape/web/*-{normal,data,shadow,relief,paint}.webp, derived from elevation data, and the stars in
src/AlmScape/web/stars.bin carry the terms below.

Copernicus WorldDEM-30 (Copernicus DEM GLO-30)
----------------------------------------------

produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space
GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved

The organisations in charge of the Copernicus programme by law or by delegation do not incur
any liability for any use of the Copernicus WorldDEM-30.

Whoever passes these images or adaptations of them on is bound by the same notices. AlmScape is
not endorsed by the European Union, ESA, DLR or Airbus.

Licence: https://docs.sentinel-hub.com/api/latest/static/files/data/dem/resources/license/License-COPDEM-30.pdf

HYG star database
-----------------

src/AlmScape/web/stars.bin is derived from the HYG database v4.0 by David Nash (astronexus),
https://github.com/astronexus/HYG-Database, which combines the Hipparcos Catalogue, the Yale Bright Star
Catalogue and the Gliese Catalogue of Nearby Stars. It is licensed under the Creative Commons
Attribution-ShareAlike 4.0 International licence (https://creativecommons.org/licenses/by-sa/4.0/),
and so is stars.bin; the licence does not extend to the code.

Changes: reduced to the stars down to magnitude 6.5 without the Sun and without companions counted
twice, and to position, magnitude and colour, rounded and repacked by scene/stars.py.

Snow texture
------------

src/AlmScape/web/snow.webp is made by scene/snow.py from "Snow 02" by Poly Haven
(https://polyhaven.com/a/snow_02), which is in the public domain under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/).

Trees and rocks
---------------

The pictures src/AlmScape/web/trees-*.webp are made by scene/trees.py from these models and textures by Poly Haven,
which are in the public domain under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/):

- https://polyhaven.com/a/fir_tree_01
- https://polyhaven.com/a/fir_sapling_medium
- https://polyhaven.com/a/pine_sapling_medium
- https://polyhaven.com/a/boulder_01
- https://polyhaven.com/a/rock_moss_set_01
- https://polyhaven.com/a/aerial_grass_rock
- https://polyhaven.com/a/pine_bark

Weather data
------------

Weather data by Open-Meteo.com (https://open-meteo.com/), licensed under CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). The app fetches it at run time and turns it into
visual effects. The free API is for non-commercial use: https://open-meteo.com/en/terms

The name of a location that was not picked from the search comes from the Nominatim service of
OpenStreetMap (https://nominatim.openstreetmap.org/), data © OpenStreetMap contributors, ODbL
(https://www.openstreetmap.org/copyright).

Weather warnings, when switched on, are open data of the Czech Hydrometeorological Institute (ČHMÚ,
https://opendata.chmi.cz/), and the district of the location comes from the register of territorial
identification (RÚIAN) of © ČÚZK (https://ags.cuzk.cz/), both licensed under CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). The app shows only what concerns that district and
shortens it; src/AlmScape/orp.json pairs the districts of RÚIAN with the codes of the warnings.

The place search uses the Open-Meteo geocoding API, with data from GeoNames
(https://www.geonames.org/), licensed under CC BY 4.0.

Microsoft Windows SDK .NET projection
-------------------------------------

The exe contains Microsoft.Windows.SDK.NET and WinRT.Runtime, © Microsoft Corporation, distributed
under the Microsoft Windows SDK licence: https://aka.ms/WinSDKLicenseURL

Microsoft Edge WebView2 SDK
---------------------------

Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * The name of Microsoft Corporation, or the names of its contributors 
may not be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
.NET
----

The exe contains the .NET runtime, © .NET Foundation and contributors, MIT licence:
https://github.com/dotnet/runtime/blob/main/LICENSE.TXT
