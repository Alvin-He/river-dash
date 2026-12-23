# URI Schema / Aliasing:

### Primitives:

-/.../name -> Numeric Sized / Message

### Enums:

/.../name -> Enum // refers to the enum it self
/.../name/variant_name // refers to the specific variant
/.../name@discriminant // refers to the variant with discriminant

### Groups / Records / Array like:

/.../name // refer to the group it self
/root/parent/child/... // refers to items within a group
/root/parent@0 // refers to the child at index 0

### ADTs / TaggedUnion Like:

/.../name // refers to the ADT it self
/.../name/variant_name // refers to the specific variant
/.../name@discriminant // refers to the variant with discriminant

### Type specified URI:

/parent:parent-type/child:ADT/..

### Possibly non exiting fields

/parent/?child // refers to child that may not exist or be deleted while it existed before

Special Characters:

- / - Specifies a named hierarchy level (ex: from Group to F32)
- @ - Specifies a indexed hierarchy level (ex: from ADT to variant Name)
- : - Specifies Type for the previous level
- ? - Specifies possibly Undefined/Optional type
- % - %encoded value

Escaping:
%encode / URL encode all the special characters, any other characters optionally encoded will also be resolved
some invalid characters in URL are accepted such as space. As long as they are are not part of special characters

# ABNF Spec

```mermaid
railroad-abnf

; Top Level Alias
alias = [sep-hierarchy-named] level-named *(level-named / level-indexed) [level-named sep-hierarchy-named];

; Levels
level-named = sep-hierarchy-named [sep-optional] string [type-specifier];
level-indexed = sep-hierarchy-indexed [sep-optional] (integer / "active") [type-specifier];

; Type
type-specifier = sep-type type;
type = "I16" / "I32" / "I64" / "U16" / "U32" / "U64" / "F32" / "F64" / "Message" / "Enum" / "ADT" / "Group" / "Record";

; Special Characters
sep-hierarchy-named = "/";
sep-hierarchy-indexed = "@";
sep-type = ":";
sep-optional = "?";
sep-url-encode = "%";

; Text
integer = ["-"] *(%x30-39);
string = 1*(utf8-no-sep-chars / url-encoded-utf8);

; URL Encoded UTF-8
url-encoded-utf8 = sep-url-encode 1*(%x00-FFFFFFFF);

; Skipping / @ : ? %
utf8-no-sep-chars = %x00-24 / %x26-2E / %x30-39 / %x3B-3E / %x41-FFFFFFFF;

```
